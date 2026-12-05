from __future__ import annotations

import io
import json
import uuid
from datetime import timedelta

import jwt
import pymupdf
from fastapi.testclient import TestClient

from app.api.v1.pdf import get_storage
from app.core.config import get_settings
from app.core.security import utc_now
from app.main import app
from app.models.file import StoredFile
from app.services.storage_service import InMemoryStorageBackend, create_download_token


def _make_simple_pdf(text: str = "Tài liệu kiểm thử bảo mật") -> bytes:
    doc = pymupdf.open()
    try:
        page = doc.new_page()
        page.insert_htmlbox(
            pymupdf.Rect(40, 40, 500, 180),
            f"<div style='font-family:sans-serif;font-size:14px;'>{text}</div>",
        )
        return doc.tobytes()
    finally:
        doc.close()


def test_security_rejects_malicious_payloads_and_sanitizes_path_traversal(
    client: TestClient,
) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "sec1@pdfviet.vn",
                "password": "StrongPassword@2026",
                "full_name": "Sec Tester",
            },
        )
        headers = {"Authorization": f"Bearer {reg.json()['data']['access_token']}"}

        # 1. File thực thi PE (.exe MZ...) đổi đuôi sang .pdf -> bị chặn
        exe_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "compress-medium", "options_json": "{}"},
            files=[("files", ("payload.pdf", b"MZ\x90\x00\x03\x00\x00\x00evil", "application/pdf"))],
        )
        assert exe_res.status_code == 400
        assert exe_res.json()["error"]["code"] == "INVALID_PDF_SIGNATURE"

        # 2. Payload XSS/HTML giả dạng PDF -> bị chặn
        xss_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "merge-pdf", "options_json": "{}"},
            files=[
                ("files", ("xss1.pdf", b"<script>alert(1)</script>", "application/pdf")),
                ("files", ("xss2.pdf", b"<script>alert(2)</script>", "application/pdf")),
            ],
        )
        assert xss_res.status_code == 400
        assert xss_res.json()["error"]["code"] == "INVALID_PDF_SIGNATURE"

        # 3. File ZIP / giả ảnh JPG -> bị chặn
        bad_img = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "jpg-to-pdf", "options_json": "{}"},
            files=[("files", ("fake.jpg", b"PK\x03\x04notanimage", "image/jpeg"))],
        )
        assert bad_img.status_code == 400
        assert bad_img.json()["error"]["code"] == "CORRUPTED_IMAGE"

        # 4. Path traversal trong tên file -> phải bị sanitize, không lưu đường dẫn hệ thống
        trav_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "optimize-pdf", "options_json": "{}"},
            files=[
                (
                    "files",
                    ("../../../../etc/passwd.pdf", _make_simple_pdf(), "application/pdf"),
                )
            ],
        )
        assert trav_res.status_code == 200
        data = trav_res.json()["data"]
        assert ".." not in data["input_filename"]
        assert "/" not in data["output_filename"]
        assert "\\" not in data["output_filename"]
        assert data["input_filename"] == "passwd.pdf"
    finally:
        app.dependency_overrides.pop(get_storage, None)


def test_security_cross_user_isolation_tampered_tokens_and_expired_files(
    client: TestClient, db_session
) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        # Tạo User A & User B
        user_a = client.post(
            "/api/v1/auth/register",
            json={"email": "usera@pdfviet.vn", "password": "StrongPassword@2026", "full_name": "User A"},
        ).json()["data"]
        client.cookies.clear()
        user_b = client.post(
            "/api/v1/auth/register",
            json={"email": "userb@pdfviet.vn", "password": "StrongPassword@2026", "full_name": "User B"},
        ).json()["data"]
        client.cookies.clear()

        headers_a = {"Authorization": f"Bearer {user_a['access_token']}"}
        headers_b = {"Authorization": f"Bearer {user_b['access_token']}"}

        # User A xử lý file
        res_a = client.post(
            "/api/v1/pdf/process",
            headers=headers_a,
            data={"tool_slug": "optimize-pdf", "options_json": "{}"},
            files=[("files", ("secret_a.pdf", _make_simple_pdf("Dữ liệu mật của A"), "application/pdf"))],
        )
        assert res_a.status_code == 200
        file_id = res_a.json()["data"]["output_file_id"]

        # User B cố tải file của User A (không có token) -> 403
        dl_b = client.get(f"/api/v1/files/{file_id}/download", headers=headers_b)
        assert dl_b.status_code == 403
        assert dl_b.json()["error"]["code"] == "FORBIDDEN_FILE_ACCESS"

        # User B không thấy lịch sử của User A
        hist_b = client.get("/api/v1/history", headers=headers_b)
        assert hist_b.status_code == 200
        assert hist_b.json()["data"] == []

        # Token chữ ký giả mạo -> 403
        tampered = client.get(f"/api/v1/files/{file_id}/download?token=9999999999.deadbeef")
        assert tampered.status_code == 403

        # Token đã hết hạn -> 403
        expired_tok = create_download_token(file_id, expires_in_seconds=-10)
        expired_dl = client.get(f"/api/v1/files/{file_id}/download?token={expired_tok}")
        assert expired_dl.status_code == 403

        # File đã hết hạn TTL trong DB -> 410 GONE
        stored = db_session.get(StoredFile, uuid.UUID(file_id))
        assert stored is not None
        stored.expires_at = utc_now() - timedelta(minutes=5)
        db_session.add(stored)
        db_session.commit()

        valid_tok = create_download_token(file_id, expires_in_seconds=600)
        ttl_dl = client.get(f"/api/v1/files/{file_id}/download?token={valid_tok}")
        assert ttl_dl.status_code == 410
        assert ttl_dl.json()["error"]["code"] == "FILE_EXPIRED"

        # JWT giả mạo / sai chữ ký -> 401
        settings = get_settings()
        bad_jwt = jwt.encode(
            {"sub": str(uuid.uuid4()), "type": "access"},
            "wrong-secret-key-0000000000000000",
            algorithm=settings.jwt_algorithm,
        )
        me_bad = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {bad_jwt}"})
        assert me_bad.status_code == 401
    finally:
        app.dependency_overrides.pop(get_storage, None)


def test_security_rejects_encrypted_pdf_on_ocr_and_ai(client: TestClient) -> None:
    doc = pymupdf.open()
    doc.new_page()
    locked_bytes = doc.tobytes(
        encryption=pymupdf.PDF_ENCRYPT_AES_256,
        user_pw="MatKhau@99",
        owner_pw="MatKhau@99",
    )
    doc.close()

    # AI từ chối PDF mã hóa
    ai_res = client.post(
        "/api/v1/ai/analyze-pdf",
        files={"file": ("locked.pdf", locked_bytes, "application/pdf")},
        data={"task_type": "summary", "user_consent": "true"},
    )
    assert ai_res.status_code == 400
    assert ai_res.json()["error"]["code"] == "PDF_ENCRYPTED"

    # OCR từ chối PDF mã hóa
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        ocr_res = client.post(
            "/api/v1/pdf/process",
            data={"tool_slug": "ocr-scanned-pdf", "options_json": "{}"},
            files=[("files", ("locked.pdf", locked_bytes, "application/pdf"))],
        )
        assert ocr_res.status_code == 400
        assert ocr_res.json()["error"]["code"] == "PDF_ENCRYPTED"
    finally:
        app.dependency_overrides.pop(get_storage, None)
