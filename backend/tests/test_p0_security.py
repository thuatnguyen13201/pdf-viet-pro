from __future__ import annotations

import socket
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AppException
from app.core.rate_limit import extract_trusted_client_ip
from app.api.v1.deps import require_admin
from app.main import app
from app.models.user import Role, User, UserRole
from app.services.antivirus_service import AntivirusService


def test_csrf_double_submit_enforced_and_origin_checked(raw_client: TestClient) -> None:
    # 1. Lấy CSRF token hợp lệ
    csrf_res = raw_client.get("/api/v1/auth/csrf")
    assert csrf_res.status_code == 200
    csrf_token = csrf_res.json()["data"]["csrf_token"]
    assert raw_client.cookies.get("pdfviet_csrf_token") == csrf_token

    # 2. Request ghi dữ liệu khi đã có cookie nhưng thiếu X-CSRF-Token -> 403
    no_header = raw_client.post("/api/v1/auth/guest")
    assert no_header.status_code == 403
    assert no_header.json()["error"]["code"] == "CSRF_VALIDATION_FAILED"

    # 3. X-CSRF-Token sai -> 403
    wrong_header = raw_client.post(
        "/api/v1/auth/guest",
        headers={"X-CSRF-Token": "tampered-token"},
    )
    assert wrong_header.status_code == 403
    assert wrong_header.json()["error"]["code"] == "CSRF_VALIDATION_FAILED"

    # 4. Origin lạ -> 403 CSRF_ORIGIN_FORBIDDEN
    bad_origin = raw_client.post(
        "/api/v1/auth/guest",
        headers={"X-CSRF-Token": csrf_token, "Origin": "https://evil-attacker.example"},
    )
    assert bad_origin.status_code == 403
    assert bad_origin.json()["error"]["code"] == "CSRF_ORIGIN_FORBIDDEN"

    # 5. Khớp Double-Submit Cookie + Header -> 200
    ok_res = raw_client.post(
        "/api/v1/auth/guest",
        headers={"X-CSRF-Token": csrf_token},
    )
    assert ok_res.status_code == 200


def test_rate_limit_blocks_brute_force_and_trusted_proxy_prevents_spoofing(
    client: TestClient,
) -> None:
    settings = get_settings()
    settings.rate_limit_enabled = True
    # Tắt Redis live để kiểm thử bộ đếm rate limit nội bộ (và đảm bảo chạy không cần Redis ngoài)
    with patch("app.core.rate_limit.get_redis_manager", side_effect=RuntimeError("mock offline")):
        for _ in range(10):
            res = client.post(
                "/api/v1/auth/login",
                json={"email": "nobody@pdfviet.vn", "password": "WrongPassword123"},
                # Giả mạo X-Forwarded-For từ client không nằm trong trusted proxy -> bị bỏ qua
                headers={"X-Forwarded-For": "1.2.3.4"},
            )
            assert res.status_code == 401

        blocked = client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@pdfviet.vn", "password": "WrongPassword123"},
            headers={"X-Forwarded-For": "9.9.9.9"},
        )
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"

    # Kiểm tra extract_trusted_client_ip
    untrusted_req = SimpleNamespace(
        client=SimpleNamespace(host="203.0.113.10"),
        headers={"X-Forwarded-For": "1.1.1.1"},
    )
    assert extract_trusted_client_ip(untrusted_req) == "203.0.113.10"

    trusted_req = SimpleNamespace(
        client=SimpleNamespace(host="172.18.0.5"),
        headers={"X-Forwarded-For": "9.9.9.9, 198.51.100.42, 172.18.0.5"},
    )
    assert extract_trusted_client_ip(trusted_req) == "198.51.100.42"


def test_token_version_revocation_and_rbac_admin_guard(
    client: TestClient,
    db_session: Session,
) -> None:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "revoke@pdfviet.vn",
            "password": "StrongPassword@2026",
            "full_name": "Token Revoke Tester",
        },
    )
    assert reg.status_code == 201
    access_token = reg.json()["data"]["access_token"]
    headers = {"Authorization": f"Bearer {access_token}"}

    me_ok = client.get("/api/v1/auth/me", headers=headers)
    assert me_ok.status_code == 200

    # Tăng token_version -> token cũ bị thu hồi ngay lập tức
    user = db_session.query(User).filter(User.email == "revoke@pdfviet.vn").one()
    user.token_version += 1
    db_session.commit()

    me_revoked = client.get("/api/v1/auth/me", headers=headers)
    assert me_revoked.status_code == 401
    assert me_revoked.json()["error"]["code"] == "AUTHENTICATION_REQUIRED"

    # Kiểm tra dependency require_admin chặn member (403) và cho phép admin
    member_user = User(email="m@pdfviet.vn", password_hash="x", full_name="M")
    member_user.user_roles = [UserRole(role=Role(name="member"))]
    with pytest.raises(AppException) as exc_info:
        require_admin(member_user)
    assert exc_info.value.status_code == 403

    admin_user = User(email="a@pdfviet.vn", password_hash="x", full_name="A")
    admin_user.user_roles = [UserRole(role=Role(name="admin"))]
    assert require_admin(admin_user).email == "a@pdfviet.vn"


def test_production_secrets_validator_rejects_weak_defaults() -> None:
    weak = Settings(
        app_env="production",
        jwt_secret_key="change-this-to-a-long-random-hex-secret-in-production",
        postgres_password="change_me_postgres_password",
        s3_secret_key="change_me_minio_secret",
        cookie_secure=False,
        csrf_enabled=False,
        clamav_enabled=False,
    )
    with pytest.raises(RuntimeError):
        weak.validate_production_secrets()

    strong = Settings(
        app_env="production",
        jwt_secret_key="a" * 64,
        postgres_password="StrongPostgresPassword_2026!",
        s3_secret_key="StrongMinioSecret_2026!",
        cookie_secure=True,
        csrf_enabled=True,
        clamav_enabled=True,
    )
    strong.validate_production_secrets()


def test_antivirus_service_detects_eicar_and_fails_closed() -> None:
    settings = get_settings()
    orig = settings.clamav_enabled
    settings.clamav_enabled = True
    try:
        service = AntivirusService()

        # 1. File sạch -> OK
        clean_sock = MagicMock()
        clean_sock.__enter__.return_value = clean_sock
        clean_sock.recv.side_effect = [b"stream: OK\n\x00", b""]
        with patch("app.services.antivirus_service.socket.create_connection", return_value=clean_sock):
            service.scan_bytes(b"%PDF-1.4 clean", "clean.pdf")

        # 2. Phát hiện mã độc EICAR -> 400 MALWARE_DETECTED
        dirty_sock = MagicMock()
        dirty_sock.__enter__.return_value = dirty_sock
        dirty_sock.recv.side_effect = [b"stream: Win.Test.EICAR_HDB-1 FOUND\n\x00", b""]
        eicar = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
        with patch("app.services.antivirus_service.socket.create_connection", return_value=dirty_sock):
            with pytest.raises(AppException) as malware_exc:
                service.scan_bytes(eicar, "eicar.pdf")
            assert malware_exc.value.status_code == 400
            assert malware_exc.value.code == "MALWARE_DETECTED"

        # 3. ClamAV sập -> fail closed 503 ANTIVIRUS_UNAVAILABLE
        with patch("app.services.antivirus_service.socket.create_connection", side_effect=OSError("down")):
            with pytest.raises(AppException) as down_exc:
                service.scan_bytes(b"%PDF-1.4 test", "test.pdf")
            assert down_exc.value.status_code == 503
            assert down_exc.value.code == "ANTIVIRUS_UNAVAILABLE"
    finally:
        settings.clamav_enabled = orig
