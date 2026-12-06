from __future__ import annotations

import uuid
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.pdf import get_storage
from app.core.config import get_settings
from app.core.security import utc_now
from app.main import app
from app.models.processing import UserHistory
from app.models.user import OAuthAccount, OAuthState, User, UserRole
from app.services.google_oauth_service import sanitize_next_path
from app.services.storage_service import InMemoryStorageBackend
from tests.conftest import build_minimal_pdf_bytes


def _mock_google_exchange(claims_factory):
    def _fake_post(url: str, data: dict, timeout: float):
        assert url == "https://oauth2.googleapis.com/token"
        assert data["code_verifier"]
        return SimpleNamespace(
            status_code=200,
            json=lambda: {"id_token": f"mock-id-token-for-{data['code']}", "access_token": "mock-at"},
        )

    def _fake_verify(token_str: str, request_obj, audience: str):
        return claims_factory(token_str, audience)

    return _fake_post, _fake_verify


def test_google_oauth_requires_real_credentials_and_blocks_open_redirect(client: TestClient) -> None:
    settings = get_settings()
    orig_id = settings.google_client_id
    orig_secret = settings.google_client_secret
    settings.google_client_id = ""
    settings.google_client_secret = ""
    try:
        res = client.post("/api/v1/auth/google/start", json={"next_path": "/ai-pdf"})
        assert res.status_code == 503
        assert res.json()["error"]["code"] == "GOOGLE_OAUTH_NOT_CONFIGURED"

        assert sanitize_next_path("https://evil.example/steal") == "/"
        assert sanitize_next_path("//evil.example") == "/"
        assert sanitize_next_path("/auth/google/callback?x=1") == "/"
        assert sanitize_next_path("/xu-ly-hang-loat") == "/xu-ly-hang-loat"
    finally:
        settings.google_client_id = orig_id
        settings.google_client_secret = orig_secret


def test_google_oauth_signup_relogin_switch_account_and_replay_protection(
    client: TestClient,
    db_session: Session,
) -> None:
    settings = get_settings()
    orig_id = settings.google_client_id
    orig_secret = settings.google_client_secret
    settings.google_client_id = "test-google-client-id.apps.googleusercontent.com"
    settings.google_client_secret = "test-google-client-secret"

    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        # 1. Start OAuth cho Google User A (đăng ký lần đầu)
        start_a = client.post(
            "/api/v1/auth/google/start",
            json={"next_path": "/xu-ly-hang-loat", "redirect_origin": "http://localhost:3000"},
        )
        assert start_a.status_code == 200
        auth_url_a = start_a.json()["data"]["authorization_url"]
        qs_a = parse_qs(urlparse(auth_url_a).query)
        assert qs_a["code_challenge_method"] == ["S256"]
        assert qs_a["prompt"] == ["select_account"]
        state_a = qs_a["state"][0]
        nonce_a = qs_a["nonce"][0]

        def _claims_a(token_str: str, audience: str):
            return {
                "iss": "https://accounts.google.com",
                "aud": audience,
                "sub": "google-sub-aaa-111",
                "email": "googlea@pdfviet.vn",
                "email_verified": True,
                "name": "Nguyễn Google A",
                "picture": "https://lh3.googleusercontent.com/a/avatarA",
                "nonce": nonce_a,
            }

        fake_post_a, fake_verify_a = _mock_google_exchange(_claims_a)
        with (
            patch("app.services.google_oauth_service.httpx.post", side_effect=fake_post_a),
            patch("app.services.google_oauth_service.google_id_token.verify_oauth2_token", side_effect=fake_verify_a),
        ):
            cb_a = client.post(
                "/api/v1/auth/google/callback",
                json={"code": "auth-code-a1", "state": state_a},
            )
            assert cb_a.status_code == 200
            data_a = cb_a.json()["data"]
            assert data_a["is_new_user"] is True
            assert data_a["next_path"] == "/xu-ly-hang-loat"
            assert data_a["user"]["email"] == "googlea@pdfviet.vn"
            assert data_a["user"]["avatar_url"] == "https://lh3.googleusercontent.com/a/avatarA"
            assert "member" in data_a["user"]["roles"]
            assert "admin" not in data_a["user"]["roles"]
            token_a = data_a["access_token"]

            # Replay cùng state/code lần 2 -> bị chặn (409)
            replay = client.post(
                "/api/v1/auth/google/callback",
                json={"code": "auth-code-a1", "state": state_a},
            )
            assert replay.status_code == 409
            assert replay.json()["error"]["code"] == "OAUTH_CALLBACK_ALREADY_PROCESSED"

        # 2. User A xử lý 1 file PDF -> có lịch sử riêng
        headers_a = {"Authorization": f"Bearer {token_a}"}
        proc_res = client.post(
            "/api/v1/pdf/process",
            headers=headers_a,
            data={"tool_slug": "compress-medium", "options_json": "{}"},
            files=[("files", ("tailieu_a.pdf", build_minimal_pdf_bytes(), "application/pdf"))],
        )
        assert proc_res.status_code == 200

        # 3. Đăng nhập lại bằng chính Google A -> KHÔNG tạo tài khoản trùng, giữ nguyên lịch sử
        start_a2 = client.post("/api/v1/auth/google/start", json={"next_path": "/ai-pdf"})
        qs_a2 = parse_qs(urlparse(start_a2.json()["data"]["authorization_url"]).query)
        nonce_a = qs_a2["nonce"][0]
        fake_post_a2, fake_verify_a2 = _mock_google_exchange(_claims_a)
        with (
            patch("app.services.google_oauth_service.httpx.post", side_effect=fake_post_a2),
            patch("app.services.google_oauth_service.google_id_token.verify_oauth2_token", side_effect=fake_verify_a2),
        ):
            cb_a2 = client.post(
                "/api/v1/auth/google/callback",
                json={"code": "auth-code-a2", "state": qs_a2["state"][0]},
            )
            assert cb_a2.status_code == 200
            assert cb_a2.json()["data"]["is_new_user"] is False
            assert cb_a2.json()["data"]["user"]["id"] == data_a["user"]["id"]

        hist_a = client.get("/api/v1/history", headers=headers_a).json()["data"]
        assert len(hist_a) == 1

        # 4. Đăng xuất sau khi đăng nhập Google -> lịch sử DB vẫn giữ nguyên
        logout_res = client.post("/api/v1/auth/logout", headers=headers_a)
        assert logout_res.status_code == 200
        assert len(db_session.scalars(select(UserHistory)).all()) == 1

        # 5. Đổi sang Google Account B -> cô lập hoàn toàn, không nhìn thấy lịch sử A
        start_b = client.post("/api/v1/auth/google/start", json={"next_path": "/ai-pdf"})
        qs_b = parse_qs(urlparse(start_b.json()["data"]["authorization_url"]).query)
        nonce_b = qs_b["nonce"][0]
        fake_post_b, fake_verify_b = _mock_google_exchange(
            lambda t, aud: {
                "iss": "accounts.google.com",
                "aud": aud,
                "sub": "google-sub-bbb-222",
                "email": "googleb@pdfviet.vn",
                "email_verified": True,
                "name": "Trần Google B",
                "picture": "https://lh3.googleusercontent.com/a/avatarB",
                "nonce": nonce_b,
            }
        )
        with (
            patch("app.services.google_oauth_service.httpx.post", side_effect=fake_post_b),
            patch("app.services.google_oauth_service.google_id_token.verify_oauth2_token", side_effect=fake_verify_b),
        ):
            cb_b = client.post(
                "/api/v1/auth/google/callback",
                json={"code": "auth-code-b1", "state": qs_b["state"][0]},
            )
            assert cb_b.status_code == 200
            token_b = cb_b.json()["data"]["access_token"]
            assert cb_b.json()["data"]["user"]["id"] != data_a["user"]["id"]

        hist_b = client.get("/api/v1/history", headers={"Authorization": f"Bearer {token_b}"}).json()["data"]
        assert hist_b == []

        # 6. Tài khoản chưa có role (mồ côi profile role) khi đăng nhập Google được tự gán member an toàn
        u_a = db_session.scalar(select(User).where(User.email == "googlea@pdfviet.vn"))
        for ur in list(u_a.user_roles):
            db_session.delete(ur)
        db_session.commit()
        start_a3 = client.post("/api/v1/auth/google/start", json={"next_path": "/ho-so"})
        qs_a3 = parse_qs(urlparse(start_a3.json()["data"]["authorization_url"]).query)
        nonce_a = qs_a3["nonce"][0]
        fake_post_a3, fake_verify_a3 = _mock_google_exchange(_claims_a)
        with (
            patch("app.services.google_oauth_service.httpx.post", side_effect=fake_post_a3),
            patch("app.services.google_oauth_service.google_id_token.verify_oauth2_token", side_effect=fake_verify_a3),
        ):
            cb_a3 = client.post(
                "/api/v1/auth/google/callback",
                json={"code": "auth-code-a3", "state": qs_a3["state"][0]},
            )
            assert cb_a3.status_code == 200
            assert "member" in cb_a3.json()["data"]["user"]["roles"]
    finally:
        settings.google_client_id = orig_id
        settings.google_client_secret = orig_secret
        app.dependency_overrides.pop(get_storage, None)


def test_google_oauth_email_linking_security_and_failure_cases(
    client: TestClient,
    db_session: Session,
) -> None:
    settings = get_settings()
    orig_id = settings.google_client_id
    orig_secret = settings.google_client_secret
    settings.google_client_id = "test-google-client-id.apps.googleusercontent.com"
    settings.google_client_secret = "test-google-client-secret"
    try:
        # 1. Đăng ký tài khoản email/password (chưa xác minh email)
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "localuser@pdfviet.vn",
                "password": "LocalPassword@2026",
                "full_name": "Tên Gốc Người Dùng",
            },
        )
        assert reg.status_code == 201

        # Thử đăng nhập Google trùng email với tài khoản CHƯA xác minh -> bị chặn chống pre-hijack (409)
        s1 = client.post("/api/v1/auth/google/start", json={})
        q1 = parse_qs(urlparse(s1.json()["data"]["authorization_url"]).query)
        fp1, fv1 = _mock_google_exchange(
            lambda t, aud: {
                "iss": "https://accounts.google.com",
                "aud": aud,
                "sub": "google-sub-local-1",
                "email": "localuser@pdfviet.vn",
                "email_verified": True,
                "name": "Tên Từ Google",
                "nonce": q1["nonce"][0],
            }
        )
        with (
            patch("app.services.google_oauth_service.httpx.post", side_effect=fp1),
            patch("app.services.google_oauth_service.google_id_token.verify_oauth2_token", side_effect=fv1),
        ):
            r_unverified = client.post(
                "/api/v1/auth/google/callback",
                json={"code": "c1", "state": q1["state"][0]},
            )
            assert r_unverified.status_code == 409
            assert r_unverified.json()["error"]["code"] == "OAUTH_UNVERIFIED_EMAIL_CONFLICT"

        # 2. Khi tài khoản nội bộ đã xác minh email -> liên kết an toàn, KHÔNG ghi đè full_name gốc
        local_user = db_session.scalar(select(User).where(User.email == "localuser@pdfviet.vn"))
        local_user.is_verified = True
        db_session.commit()

        s2 = client.post("/api/v1/auth/google/start", json={})
        q2 = parse_qs(urlparse(s2.json()["data"]["authorization_url"]).query)
        fp2, fv2 = _mock_google_exchange(
            lambda t, aud: {
                "iss": "https://accounts.google.com",
                "aud": aud,
                "sub": "google-sub-local-1",
                "email": "localuser@pdfviet.vn",
                "email_verified": True,
                "name": "Tên Từ Google Khác",
                "picture": "https://lh3.googleusercontent.com/a/localPic",
                "nonce": q2["nonce"][0],
            }
        )
        with (
            patch("app.services.google_oauth_service.httpx.post", side_effect=fp2),
            patch("app.services.google_oauth_service.google_id_token.verify_oauth2_token", side_effect=fv2),
        ):
            r_linked = client.post(
                "/api/v1/auth/google/callback",
                json={"code": "c2", "state": q2["state"][0]},
            )
            assert r_linked.status_code == 200
            assert r_linked.json()["data"]["user"]["full_name"] == "Tên Gốc Người Dùng"
            assert r_linked.json()["data"]["user"]["avatar_url"] == "https://lh3.googleusercontent.com/a/localPic"

        # 3. Đổi sang Google sub khác nhưng cùng email đã liên kết sub trước -> bị chặn (409)
        s3 = client.post("/api/v1/auth/google/start", json={})
        q3 = parse_qs(urlparse(s3.json()["data"]["authorization_url"]).query)
        fp3, fv3 = _mock_google_exchange(
            lambda t, aud: {
                "iss": "https://accounts.google.com",
                "aud": aud,
                "sub": "google-sub-attacker-999",
                "email": "localuser@pdfviet.vn",
                "email_verified": True,
                "name": "Attacker",
                "nonce": q3["nonce"][0],
            }
        )
        with (
            patch("app.services.google_oauth_service.httpx.post", side_effect=fp3),
            patch("app.services.google_oauth_service.google_id_token.verify_oauth2_token", side_effect=fv3),
        ):
            r_conflict = client.post(
                "/api/v1/auth/google/callback",
                json={"code": "c3", "state": q3["state"][0]},
            )
            assert r_conflict.status_code == 409
            assert r_conflict.json()["error"]["code"] == "OAUTH_PROVIDER_CONFLICT"

        # 4. Callback thất bại khi Google email_verified=False hoặc sai nonce hoặc state hết hạn
        s4 = client.post("/api/v1/auth/google/start", json={})
        q4 = parse_qs(urlparse(s4.json()["data"]["authorization_url"]).query)
        fp4, fv4 = _mock_google_exchange(
            lambda t, aud: {
                "iss": "https://accounts.google.com",
                "aud": aud,
                "sub": "sub-unverified",
                "email": "unv@pdfviet.vn",
                "email_verified": False,
                "nonce": q4["nonce"][0],
            }
        )
        with (
            patch("app.services.google_oauth_service.httpx.post", side_effect=fp4),
            patch("app.services.google_oauth_service.google_id_token.verify_oauth2_token", side_effect=fv4),
        ):
            r_bad_email = client.post(
                "/api/v1/auth/google/callback",
                json={"code": "c4", "state": q4["state"][0]},
            )
            assert r_bad_email.status_code == 400
            assert r_bad_email.json()["error"]["code"] == "GOOGLE_EMAIL_UNVERIFIED"

        # State hết hạn
        s5 = client.post("/api/v1/auth/google/start", json={})
        q5 = parse_qs(urlparse(s5.json()["data"]["authorization_url"]).query)
        st_row = db_session.scalars(select(OAuthState)).all()[-1]
        st_row.expires_at = utc_now() - timedelta(minutes=1)
        db_session.commit()
        r_exp = client.post(
            "/api/v1/auth/google/callback",
            json={"code": "c5", "state": q5["state"][0]},
        )
        assert r_exp.status_code == 400
        assert r_exp.json()["error"]["code"] == "OAUTH_STATE_EXPIRED"

        # 5. Đăng nhập email/password kèm remember_me=true vẫn hoạt động bình thường
        login_rm = client.post(
            "/api/v1/auth/login",
            json={
                "email": "localuser@pdfviet.vn",
                "password": "LocalPassword@2026",
                "remember_me": True,
            },
        )
        assert login_rm.status_code == 200
        assert login_rm.json()["data"]["expires_in_minutes"] == settings.remember_me_expire_days * 24 * 60

        # 6. Kiểm tra GOOGLE_REDIRECT_URI cố định KHÔNG bị ghi đè bởi redirect_origin (chống redirect_uri_mismatch)
        orig_redir = settings.google_redirect_uri
        settings.google_redirect_uri = "https://pdfviet.example.com/api/v1/auth/google/callback/"
        try:
            cfg = client.get("/api/v1/auth/google/config")
            assert cfg.status_code == 200
            assert cfg.json()["data"]["redirect_uri"] == "https://pdfviet.example.com/api/v1/auth/google/callback"
            assert "google_client_secret" not in cfg.text

            start_strict = client.post(
                "/api/v1/auth/google/start",
                json={"next_path": "/tach-pdf", "redirect_origin": "http://localhost:3000"},
            )
            assert start_strict.status_code == 200
            qs_strict = parse_qs(urlparse(start_strict.json()["data"]["authorization_url"]).query)
            assert qs_strict["redirect_uri"] == ["https://pdfviet.example.com/api/v1/auth/google/callback"]

            # Kiểm tra GET /api/v1/auth/google/callback (access_denied + state mismatch + thành công đặt cookie 302)
            r_cancel = client.get("/api/v1/auth/google/callback?error=access_denied", follow_redirects=False)
            assert r_cancel.status_code == 302
            assert "/login?notice=google_cancelled" in r_cancel.headers["location"]

            r_bad_state = client.get("/api/v1/auth/google/callback?code=c&state=wrong-state", follow_redirects=False)
            assert r_bad_state.status_code == 302
            assert "oauth_error=INVALID_OAUTH_STATE" in r_bad_state.headers["location"]

            fp_s, fv_s = _mock_google_exchange(
                lambda t, aud: {
                    "iss": "https://accounts.google.com",
                    "aud": aud,
                    "sub": "google-sub-aaa-111",
                    "email": "googlea@pdfviet.vn",
                    "email_verified": True,
                    "name": "Nguyễn Google A",
                    "nonce": qs_strict["nonce"][0],
                }
            )
            with (
                patch("app.services.google_oauth_service.httpx.post", side_effect=fp_s),
                patch("app.services.google_oauth_service.google_id_token.verify_oauth2_token", side_effect=fv_s),
            ):
                r_get_ok = client.get(
                    f"/api/v1/auth/google/callback?code=cg1&state={qs_strict['state'][0]}",
                    follow_redirects=False,
                )
                assert r_get_ok.status_code == 302
                loc = r_get_ok.headers["location"]
                assert loc.endswith("/tach-pdf")
                assert "access_token" not in loc
                assert "cg1" not in loc
        finally:
            settings.google_redirect_uri = orig_redir
    finally:
        settings.google_client_id = orig_id
        settings.google_client_secret = orig_secret
