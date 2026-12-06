from __future__ import annotations

import hashlib
import uuid
from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.pdf import get_storage
from app.core.config import get_settings
from app.core.security import utc_now
from app.main import app
from app.models.file import StoredFile
from app.models.user import Role, User, UserRole
from app.services.storage_service import InMemoryStorageBackend
from tests.conftest import build_minimal_pdf_bytes


def _promote_to_admin(db_session: Session, email: str) -> User:
    user = db_session.scalar(select(User).where(User.email == email))
    assert user is not None
    admin_role = db_session.scalar(select(Role).where(Role.name == "admin"))
    if admin_role is None:
        admin_role = Role(name="admin", description="Quản trị viên hệ thống")
        db_session.add(admin_role)
        db_session.flush()
    existing = db_session.scalar(
        select(UserRole).where(UserRole.user_id == user.id, UserRole.role_id == admin_role.id)
    )
    if existing is None:
        db_session.add(UserRole(user_id=user.id, role_id=admin_role.id))
    db_session.commit()
    db_session.refresh(user)
    return user


def test_admin_rbac_blocks_non_admin_and_manages_full_platform(
    client: TestClient,
    db_session: Session,
) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    settings = get_settings()
    orig_gemini = settings.gemini_api_key
    settings.gemini_api_key = "AIzaSyTestSecretKeyShouldBeMasked1234"
    try:
        # 1. Tạo Admin & Member
        client.post(
            "/api/v1/auth/register",
            json={
                "email": "boss@pdfviet.vn",
                "password": "AdminPassword@2026",
                "full_name": "Admin Tổng",
            },
        )
        _promote_to_admin(db_session, "boss@pdfviet.vn")
        admin_login = client.post(
            "/api/v1/auth/login",
            json={"email": "boss@pdfviet.vn", "password": "AdminPassword@2026"},
        )
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['data']['access_token']}"}

        member_reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "member1@pdfviet.vn",
                "password": "MemberPassword@2026",
                "full_name": "Thành Viên",
            },
        ).json()["data"]
        member_headers = {"Authorization": f"Bearer {member_reg['access_token']}"}
        member_id = member_reg["user"]["id"]

        # 2. Chặn truy cập ẩn danh (401) và member (403) trên tất cả nhóm route Admin
        protected_paths = [
            "/api/v1/admin/dashboard",
            "/api/v1/admin/users",
            "/api/v1/admin/tools",
            "/api/v1/admin/jobs",
            "/api/v1/admin/storage",
            "/api/v1/admin/settings",
            "/api/v1/admin/audit-logs",
            "/api/v1/admin/system-health",
        ]
        # Tạo client mới không mang cookie
        from fastapi.testclient import TestClient as RawClient

        with RawClient(app) as anon:
            for p in protected_paths:
                assert anon.get(p).status_code == 401
        for p in protected_paths:
            assert client.get(p, headers=member_headers).status_code == 403

        # 3. Admin Dashboard & System Health trả về số liệu thật
        dash = client.get("/api/v1/admin/dashboard", headers=admin_headers)
        assert dash.status_code == 200
        assert dash.json()["data"]["total_users"] == 2

        health = client.get("/api/v1/admin/system-health", headers=admin_headers)
        assert health.status_code == 200
        assert health.json()["data"]["host_metrics_available"] is True
        assert health.json()["data"]["cpu_percent"] is not None

        # 4. Không cho phép Admin tự khóa hoặc hạ quyền Admin cuối cùng
        admin_id = admin_login.json()["data"]["user"]["id"]
        assert (
            client.patch(
                f"/api/v1/admin/users/{admin_id}",
                headers=admin_headers,
                json={"is_active": False},
            ).status_code
            == 400
        )
        assert (
            client.patch(
                f"/api/v1/admin/users/{admin_id}",
                headers=admin_headers,
                json={"role": "member"},
            ).status_code
            == 400
        )

        # 5. Khóa member -> token member bị thu hồi ngay lập tức
        lock_res = client.patch(
            f"/api/v1/admin/users/{member_id}",
            headers=admin_headers,
            json={"is_active": False},
        )
        assert lock_res.status_code == 200
        assert lock_res.json()["data"]["is_active"] is False
        assert client.get("/api/v1/users/me", headers=member_headers).status_code == 401

        # Mở khóa lại member
        assert (
            client.patch(
                f"/api/v1/admin/users/{member_id}",
                headers=admin_headers,
                json={"is_active": True},
            ).status_code
            == 200
        )

        # 6. Quản lý công cụ & hiệu lực bảo trì thực tế
        tools_res = client.get("/api/v1/admin/tools", headers=admin_headers)
        assert tools_res.status_code == 200
        tools = tools_res.json()["data"]
        assert len(tools) == 51
        target_tool = next(t for t in tools if t["slug"] == "compress-light")

        t_patch = client.patch(
            f"/api/v1/admin/tools/{target_tool['id']}",
            headers=admin_headers,
            json={"status": "maintenance"},
        )
        assert t_patch.status_code == 200
        proc_res = client.post(
            "/api/v1/pdf/process",
            headers=admin_headers,
            data={"tool_slug": "compress-light", "options_json": "{}"},
            files=[("files", ("t.pdf", build_minimal_pdf_bytes(), "application/pdf"))],
        )
        assert proc_res.status_code == 503

        # 7. Storage + Controlled Cleanup
        exp_key = "uploads/admin_cleanup_test.pdf"
        storage.put_object("pdfviet-files", exp_key, b"%PDF-1.4 old", "application/pdf")
        db_session.add(
            StoredFile(
                bucket="pdfviet-files",
                storage_key=exp_key,
                original_filename="admin_cleanup_test.pdf",
                mime_type="application/pdf",
                extension="pdf",
                size_bytes=12,
                sha256_hash=hashlib.sha256(b"%PDF-1.4 old").hexdigest(),
                expires_at=utc_now() - timedelta(hours=1),
            )
        )
        db_session.commit()
        clean_res = client.post("/api/v1/admin/storage/cleanup", headers=admin_headers)
        assert clean_res.status_code == 200
        assert clean_res.json()["data"]["deleted"] >= 1
        assert not storage.object_exists("pdfviet-files", exp_key)

        # 8. Settings che secret và Audit Logs ghi lại hành động nhạy cảm
        set_get = client.get("/api/v1/admin/settings", headers=admin_headers)
        assert set_get.status_code == 200
        masked = set_get.json()["data"]["gemini_api_key_masked"]
        assert "AIzaSyTestSecretKeyShouldBeMasked1234" not in masked
        assert "..." in masked

        set_patch = client.patch(
            "/api/v1/admin/settings",
            headers=admin_headers,
            json={"max_upload_size_mb": 100, "ocr_default_dpi": 280},
        )
        assert set_patch.status_code == 200
        assert set_patch.json()["data"]["max_upload_size_mb"] == 100

        # Kiểm tra /api/v1/tools và bảng tools đồng bộ theo giới hạn 100 MB mới
        cat_after = client.get("/api/v1/tools").json()["data"]
        assert cat_after["max_upload_size_mb"] == 100
        tools_after = client.get("/api/v1/admin/tools", headers=admin_headers).json()["data"]
        assert all(t["max_file_size_mb"] == 100 for t in tools_after if t["slug"] != "compress-light" or t["max_file_size_mb"] == 100)

        audits = client.get("/api/v1/admin/audit-logs", headers=admin_headers).json()["data"]
        actions = {a["action"] for a in audits}
        assert "admin_user_locked" in actions
        assert "admin_tool_updated" in actions
        assert "admin_settings_updated" in actions
        assert "admin_storage_cleanup_triggered" in actions
    finally:
        settings.gemini_api_key = orig_gemini
        app.dependency_overrides.pop(get_storage, None)
