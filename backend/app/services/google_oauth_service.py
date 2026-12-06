from __future__ import annotations

import base64
import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urlencode, urlparse

import httpx
from fastapi import status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.core.security import create_access_token, hash_opaque_token, utc_now
from app.models.billing_admin import AuditLog
from app.models.user import OAuthAccount, OAuthState, User, UserRole
from app.repositories.user_repo import UserRepository
from app.schemas.auth import (
    GoogleOAuthCallbackResponse,
    GoogleOAuthStartResponse,
)
from app.services.auth_service import _to_user_profile

logger = logging.getLogger(__name__)

_GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
_GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
_ALLOWED_GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def sanitize_next_path(raw_next: Optional[str]) -> str:
    """Chỉ cho phép chuyển hướng nội bộ tương đối, chống Open Redirect."""
    val = (raw_next or "").strip()
    if not val:
        return "/"
    if (
        not val.startswith("/")
        or val.startswith("//")
        or "\\" in val
        or "@" in val
        or "://" in val
        or any(ch.isspace() for ch in val)
    ):
        return "/"
    # Chặn vòng lặp quay lại callback/login
    if val.startswith("/auth/google/callback"):
        return "/"
    return val


def _build_pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


class GoogleOAuthService:
    """Triển khai Google OAuth 2.0 / OIDC (Authorization Code + PKCE + State + Nonce)."""

    def __init__(self, repo: UserRepository) -> None:
        self.repo = repo
        self.settings = get_settings()

    def _require_configured(self) -> None:
        if not self.settings.google_client_id.strip() or not self.settings.google_client_secret.strip():
            raise AppException(
                message="Đăng nhập Google chưa được cấu hình trên máy chủ (thiếu GOOGLE_CLIENT_ID hoặc GOOGLE_CLIENT_SECRET).",
                code="GOOGLE_OAUTH_NOT_CONFIGURED",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

    def _resolve_redirect_uri(self, origin_hint: Optional[str]) -> str:
        # Ưu tiên tuyệt đối GOOGLE_REDIRECT_URI để khớp chính xác từng ký tự với Google Cloud Console,
        # tránh lỗi 400 redirect_uri_mismatch khi frontend chạy sau reverse proxy hoặc nhiều origin.
        explicit = self.settings.google_redirect_uri.strip().rstrip("/")
        if explicit:
            parsed_explicit = urlparse(explicit)
            if (
                parsed_explicit.scheme not in {"http", "https"}
                or not parsed_explicit.netloc
                or parsed_explicit.query
                or parsed_explicit.fragment
            ):
                raise AppException(
                    message="GOOGLE_REDIRECT_URI cấu hình trên máy chủ không hợp lệ.",
                    code="INVALID_GOOGLE_REDIRECT_URI_CONFIG",
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )
            return explicit

        if origin_hint:
            parsed = urlparse(origin_hint.strip())
            if parsed.scheme in {"http", "https"} and parsed.netloc:
                candidate_origin = f"{parsed.scheme}://{parsed.netloc}".lower()
                allowed_origins = {o.lower().rstrip("/") for o in self.settings.cors_origins_list}
                fe_parsed = urlparse(self.settings.frontend_url)
                if fe_parsed.scheme and fe_parsed.netloc:
                    allowed_origins.add(f"{fe_parsed.scheme}://{fe_parsed.netloc}".lower())
                if candidate_origin in allowed_origins:
                    return f"{parsed.scheme}://{parsed.netloc}/auth/google/callback"
                raise AppException(
                    message="Nguồn redirect OAuth không nằm trong danh sách tên miền được phép.",
                    code="OAUTH_ORIGIN_NOT_ALLOWED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
        return f"{self.settings.frontend_url.rstrip('/')}/auth/google/callback"

    def get_public_config(self) -> dict[str, Any]:
        configured = bool(
            self.settings.google_client_id.strip() and self.settings.google_client_secret.strip()
        )
        return {
            "enabled": configured,
            "redirect_uri": self.settings.effective_google_redirect_uri,
            "frontend_url": self.settings.frontend_url.rstrip("/"),
            "backend_url": self.settings.backend_url.rstrip("/"),
        }

    def start_oauth(
        self,
        next_path: Optional[str] = None,
        redirect_origin: Optional[str] = None,
    ) -> GoogleOAuthStartResponse:
        self._require_configured()
        safe_next = sanitize_next_path(next_path)
        redirect_uri = self._resolve_redirect_uri(redirect_origin)

        state = secrets.token_urlsafe(32)
        nonce = secrets.token_urlsafe(32)
        code_verifier = secrets.token_urlsafe(64)
        code_challenge = _build_pkce_challenge(code_verifier)
        now = utc_now()

        state_row = OAuthState(
            provider="google",
            state_hash=hash_opaque_token(state),
            nonce=nonce,
            code_verifier=code_verifier,
            redirect_uri=redirect_uri,
            next_path=safe_next,
            expires_at=now + timedelta(minutes=10),
        )
        self.repo.db.add(state_row)
        self.repo.db.commit()
        logger.info("Google OAuth start prepared redirect_uri=%s", redirect_uri)

        query = urlencode(
            {
                "client_id": self.settings.google_client_id.strip(),
                "redirect_uri": redirect_uri,
                "response_type": "code",
                "scope": "openid email profile",
                "state": state,
                "nonce": nonce,
                "code_challenge": code_challenge,
                "code_challenge_method": "S256",
                "access_type": "online",
                "prompt": "select_account",
            }
        )
        return GoogleOAuthStartResponse(
            authorization_url=f"{_GOOGLE_AUTH_ENDPOINT}?{query}",
            expires_in_seconds=600,
        )

    def _exchange_code_for_tokens(
        self, code: str, code_verifier: str, redirect_uri: str
    ) -> dict[str, Any]:
        payload = {
            "code": code,
            "client_id": self.settings.google_client_id.strip(),
            "client_secret": self.settings.google_client_secret.strip(),
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
            "code_verifier": code_verifier,
        }
        try:
            resp = httpx.post(_GOOGLE_TOKEN_ENDPOINT, data=payload, timeout=15.0)
        except httpx.HTTPError as exc:
            logger.warning("Không thể kết nối máy chủ OAuth Google: %s", type(exc).__name__)
            raise AppException(
                message="Không thể kết nối tới dịch vụ xác thực Google. Vui lòng thử lại.",
                code="GOOGLE_TOKEN_EXCHANGE_NETWORK_ERROR",
                status_code=status.HTTP_502_BAD_GATEWAY,
            ) from exc

        if resp.status_code != 200:
            err_code = ""
            try:
                err_payload = resp.json()
                if isinstance(err_payload, dict):
                    err_code = str(err_payload.get("error") or "")
            except Exception:
                err_code = ""
            logger.warning("Google OAuth token exchange failed status=%s error=%s", resp.status_code, err_code)
            if err_code == "redirect_uri_mismatch":
                raise AppException(
                    message="Redirect URI không khớp với cấu hình Google Cloud Console. Vui lòng kiểm tra GOOGLE_REDIRECT_URI.",
                    code="GOOGLE_REDIRECT_URI_MISMATCH",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            raise AppException(
                message="Phiên xác thực Google không hợp lệ hoặc mã ủy quyền đã hết hạn.",
                code="GOOGLE_TOKEN_EXCHANGE_FAILED",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        data = resp.json()
        if not isinstance(data, dict) or not data.get("id_token"):
            raise AppException(
                message="Google không trả về mã danh tính (ID token) hợp lệ.",
                code="GOOGLE_MISSING_ID_TOKEN",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )
        return data

    def _verify_id_token(self, id_token_str: str, expected_nonce: str) -> dict[str, Any]:
        try:
            claims = google_id_token.verify_oauth2_token(
                id_token_str,
                google_requests.Request(),
                self.settings.google_client_id.strip(),
            )
        except Exception as exc:
            raise AppException(
                message="Chữ ký ID token Google không hợp lệ hoặc đã hết hạn.",
                code="GOOGLE_INVALID_ID_TOKEN",
                status_code=status.HTTP_401_UNAUTHORIZED,
            ) from exc

        if claims.get("iss") not in _ALLOWED_GOOGLE_ISSUERS:
            raise AppException(
                message="Issuer của ID token không hợp lệ.",
                code="GOOGLE_INVALID_ISSUER",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )
        if claims.get("aud") != self.settings.google_client_id.strip():
            raise AppException(
                message="Audience của ID token không khớp ứng dụng.",
                code="GOOGLE_INVALID_AUDIENCE",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )
        if claims.get("nonce") != expected_nonce:
            raise AppException(
                message="Nonce xác thực OIDC không khớp.",
                code="GOOGLE_INVALID_NONCE",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )
        if not claims.get("sub") or not claims.get("email"):
            raise AppException(
                message="Google chưa cung cấp đủ thông tin định danh (sub/email).",
                code="GOOGLE_MISSING_IDENTITY_CLAIMS",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if claims.get("email_verified") is not True:
            raise AppException(
                message="Email tài khoản Google chưa được xác minh bởi Google.",
                code="GOOGLE_EMAIL_UNVERIFIED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return claims

    def _ensure_default_member_role(self, user: User) -> User:
        if not user.user_roles:
            member_role = self.repo.get_or_create_role("member", "Người dùng thành viên PDF VIỆT PRO")
            self.repo.db.add(UserRole(user_id=user.id, role_id=member_role.id))
            self.repo.db.flush()
            self.repo.db.refresh(user)
        return user

    def complete_callback(
        self,
        code: str,
        state_raw: str,
        ip_address: Optional[str] = None,
    ) -> GoogleOAuthCallbackResponse:
        self._require_configured()
        now = utc_now()
        state_hash = hash_opaque_token(state_raw.strip())

        # Khóa nguyên tử chống xử lý callback lặp lại (replay / F5 / StrictMode)
        claim = self.repo.db.execute(
            update(OAuthState)
            .where(
                OAuthState.state_hash == state_hash,
                OAuthState.provider == "google",
                OAuthState.consumed_at.is_(None),
            )
            .values(consumed_at=now)
        )
        self.repo.db.commit()

        state_row = self.repo.db.scalar(
            select(OAuthState).where(OAuthState.state_hash == state_hash)
        )
        if state_row is None:
            raise AppException(
                message="Trạng thái xác thực Google không tồn tại hoặc không hợp lệ.",
                code="INVALID_OAUTH_STATE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if claim.rowcount == 0:
            raise AppException(
                message="Yêu cầu xác thực Google này đã được xử lý trước đó.",
                code="OAUTH_CALLBACK_ALREADY_PROCESSED",
                status_code=status.HTTP_409_CONFLICT,
            )
        if _ensure_utc(state_row.expires_at) <= now:
            raise AppException(
                message="Phiên xác thực Google đã hết hạn. Vui lòng đăng nhập lại.",
                code="OAUTH_STATE_EXPIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        token_data = self._exchange_code_for_tokens(
            code=code.strip(),
            code_verifier=state_row.code_verifier,
            redirect_uri=state_row.redirect_uri,
        )
        claims = self._verify_id_token(token_data["id_token"], expected_nonce=state_row.nonce)

        google_sub = str(claims["sub"])
        email = str(claims["email"]).strip().lower()
        display_name = str(claims.get("name") or email.split("@")[0]).strip()[:150]
        picture = str(claims.get("picture") or "").strip()[:512] or None

        is_new_user = False

        # 1. Tìm tài khoản đã liên kết Google ID trước đó
        oauth_acc = self.repo.db.scalar(
            select(OAuthAccount).where(
                OAuthAccount.provider == "google",
                OAuthAccount.provider_user_id == google_sub,
            )
        )
        if oauth_acc is not None:
            user = self.repo.get_by_id(oauth_acc.user_id)
            if user is None:
                raise AppException(
                    message="Tài khoản liên kết không tồn tại hoặc đã bị xóa.",
                    code="USER_NOT_FOUND",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
            if not user.is_active:
                raise AppException(
                    message="Tài khoản của bạn đã bị tạm khóa. Vui lòng liên hệ quản trị viên.",
                    code="ACCOUNT_DISABLED",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            if picture and (not user.avatar_url or user.auth_provider == "google"):
                user.avatar_url = picture
                oauth_acc.avatar_url = picture
            user = self._ensure_default_member_role(user)
            user.last_login_at = now
            self.repo.db.add(
                AuditLog(
                    actor_user_id=user.id,
                    action="user_login_google",
                    resource_type="user",
                    resource_id=str(user.id),
                    ip_address=ip_address,
                    details_json={"provider": "google"},
                )
            )
            self.repo.db.commit()
        else:
            # 2. Chưa có liên kết google sub -> kiểm tra email trùng với user hiện tại
            existing_user = self.repo.get_by_email(email)
            if existing_user is not None:
                if not existing_user.is_active:
                    raise AppException(
                        message="Tài khoản của bạn đã bị tạm khóa.",
                        code="ACCOUNT_DISABLED",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )
                conflicting_oauth = self.repo.db.scalar(
                    select(OAuthAccount).where(OAuthAccount.user_id == existing_user.id)
                )
                if conflicting_oauth is not None:
                    raise AppException(
                        message=f"Email này đã được liên kết với một tài khoản {conflicting_oauth.provider} khác.",
                        code="OAUTH_PROVIDER_CONFLICT",
                        status_code=status.HTTP_409_CONFLICT,
                    )
                if not existing_user.is_verified:
                    raise AppException(
                        message="Email này đã đăng ký bằng mật khẩu nhưng chưa xác minh email. Vui lòng đăng nhập mật khẩu và xác minh email trước khi liên kết Google.",
                        code="OAUTH_UNVERIFIED_EMAIL_CONFLICT",
                        status_code=status.HTTP_409_CONFLICT,
                    )

                # Liên kết an toàn với tài khoản email đã xác minh, KHÔNG ghi đè tên/lịch sử
                self.repo.db.add(
                    OAuthAccount(
                        user_id=existing_user.id,
                        provider="google",
                        provider_user_id=google_sub,
                        provider_email=email,
                        email_verified=True,
                        avatar_url=picture,
                    )
                )
                if picture and not existing_user.avatar_url:
                    existing_user.avatar_url = picture
                existing_user.last_login_at = now
                user = self._ensure_default_member_role(existing_user)
                self.repo.db.add(
                    AuditLog(
                        actor_user_id=user.id,
                        action="google_account_linked",
                        resource_type="user",
                        resource_id=str(user.id),
                        ip_address=ip_address,
                        details_json={"provider": "google"},
                    )
                )
                self.repo.db.commit()
            else:
                # 3. Người dùng mới hoàn toàn -> tạo tài khoản + role member (không bao giờ admin)
                member_role = self.repo.get_or_create_role(
                    "member", "Người dùng thành viên PDF VIỆT PRO"
                )
                new_user = User(
                    email=email,
                    password_hash="!google_oauth_only!",
                    full_name=display_name,
                    avatar_url=picture,
                    auth_provider="google",
                    is_verified=True,
                    verified_at=now,
                    is_active=True,
                    last_login_at=now,
                )
                self.repo.db.add(new_user)
                self.repo.db.flush()
                self.repo.db.add(UserRole(user_id=new_user.id, role_id=member_role.id))
                self.repo.db.add(
                    OAuthAccount(
                        user_id=new_user.id,
                        provider="google",
                        provider_user_id=google_sub,
                        provider_email=email,
                        email_verified=True,
                        avatar_url=picture,
                    )
                )
                self.repo.db.add(
                    AuditLog(
                        actor_user_id=new_user.id,
                        action="user_registered_google",
                        resource_type="user",
                        resource_id=str(new_user.id),
                        ip_address=ip_address,
                        details_json={"provider": "google"},
                    )
                )
                self.repo.db.commit()
                user = self.repo.get_by_id(new_user.id)  # type: ignore[assignment]
                is_new_user = True

        profile = _to_user_profile(user)
        token = create_access_token(
            subject=str(user.id),
            roles=profile.roles,
            token_version=user.token_version,
        )
        return GoogleOAuthCallbackResponse(
            access_token=token,
            expires_in_minutes=self.settings.access_token_expire_minutes,
            user=profile,
            next_path=sanitize_next_path(state_row.next_path),
            is_new_user=is_new_user,
        )
