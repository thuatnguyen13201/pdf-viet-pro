from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import status
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.core.security import (
    create_access_token,
    generate_guest_token,
    hash_opaque_token,
    hash_password,
    utc_now,
    verify_password,
)
from app.models.billing_admin import AuditLog
from app.models.file import StoredFile
from app.models.processing import ProcessingJob
from app.models.user import GuestSession, User, UserToken
from app.repositories.user_repo import UserRepository
from app.schemas.auth import (
    AuthTokenResponse,
    ChangePasswordRequest,
    GuestSessionResponse,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UpdateProfileRequest,
    UserProfileDetailResponse,
    UserProfileResponse,
)
from app.services.email_service import EmailService


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _to_user_profile(user: User) -> UserProfileResponse:
    roles = [ur.role.name for ur in user.user_roles if ur.role is not None]
    return UserProfileResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        avatar_url=user.avatar_url,
        auth_provider=user.auth_provider,
        is_verified=user.is_verified,
        verified_at=user.verified_at,
        is_active=user.is_active,
        roles=roles or ["member"],
        created_at=user.created_at,
        last_login_at=user.last_login_at,
    )


class AuthService:
    """Xử lý đăng ký, đăng nhập thành viên và cấp/xác thực phiên khách."""

    def __init__(self, repo: UserRepository) -> None:
        self.repo = repo
        self.settings = get_settings()

    def register(self, payload: RegisterRequest) -> AuthTokenResponse:
        existing = self.repo.get_by_email(payload.email)
        if existing is not None:
            raise AppException(
                message="Email này đã được đăng ký tài khoản.",
                code="EMAIL_ALREADY_EXISTS",
                status_code=status.HTTP_409_CONFLICT,
            )

        password_hash = hash_password(payload.password)
        user = self.repo.create_user(
            email=payload.email,
            password_hash=password_hash,
            full_name=payload.full_name,
        )
        # Tạo token xác minh email & ghi AuditLog đăng ký
        self._issue_and_send_verification(user)
        self.repo.db.add(
            AuditLog(
                actor_user_id=user.id,
                action="user_registered",
                resource_type="user",
                resource_id=str(user.id),
                details_json={"email": user.email},
            )
        )
        self.repo.db.commit()

        profile = _to_user_profile(user)
        token = create_access_token(
            subject=str(user.id),
            roles=profile.roles,
            token_version=user.token_version,
        )
        return AuthTokenResponse(
            access_token=token,
            expires_in_minutes=self.settings.access_token_expire_minutes,
            user=profile,
        )

    def login(self, payload: LoginRequest) -> AuthTokenResponse:
        user = self.repo.get_by_email(payload.email)
        if user is None or not verify_password(payload.password, user.password_hash):
            raise AppException(
                message="Email hoặc mật khẩu không chính xác.",
                code="INVALID_CREDENTIALS",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )
        if not user.is_active:
            raise AppException(
                message="Tài khoản của bạn đã bị tạm khóa. Vui lòng liên hệ quản trị viên.",
                code="ACCOUNT_DISABLED",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        self.repo.update_last_login(user, utc_now())
        self.repo.db.add(
            AuditLog(
                actor_user_id=user.id,
                action="user_login",
                resource_type="user",
                resource_id=str(user.id),
                details_json={"email": user.email},
            )
        )
        self.repo.db.commit()
        profile = _to_user_profile(user)
        expire_minutes = (
            self.settings.remember_me_expire_days * 24 * 60
            if payload.remember_me
            else self.settings.access_token_expire_minutes
        )
        token = create_access_token(
            subject=str(user.id),
            roles=profile.roles,
            token_version=user.token_version,
            expires_delta=timedelta(minutes=expire_minutes),
        )
        return AuthTokenResponse(
            access_token=token,
            expires_in_minutes=expire_minutes,
            user=profile,
        )

    def get_profile(self, user: User) -> UserProfileResponse:
        return _to_user_profile(user)

    def _issue_and_send_verification(self, user: User) -> str:
        raw_token = secrets.token_urlsafe(32)
        now = utc_now()
        token_row = UserToken(
            user_id=user.id,
            purpose="verify_email",
            token_hash=hash_opaque_token(raw_token),
            expires_at=now + timedelta(hours=self.settings.email_verification_token_expire_hours),
        )
        self.repo.db.add(token_row)
        self.repo.db.flush()
        verify_url = f"{self.settings.frontend_url.rstrip('/')}/xac-minh-email?token={raw_token}"
        EmailService().send_verification_email(user.email, verify_url)
        return raw_token

    def request_password_reset(self, email: str, ip_address: Optional[str] = None) -> None:
        user = self.repo.get_by_email(email)
        if user is None or not user.is_active:
            return
        raw_token = secrets.token_urlsafe(32)
        now = utc_now()
        token_row = UserToken(
            user_id=user.id,
            purpose="reset_password",
            token_hash=hash_opaque_token(raw_token),
            expires_at=now + timedelta(minutes=self.settings.password_reset_token_expire_minutes),
        )
        self.repo.db.add(token_row)
        self.repo.db.add(
            AuditLog(
                actor_user_id=user.id,
                action="password_reset_requested",
                resource_type="user",
                resource_id=str(user.id),
                ip_address=ip_address,
            )
        )
        self.repo.db.commit()
        reset_url = f"{self.settings.frontend_url.rstrip('/')}/quen-mat-khau?token={raw_token}"
        EmailService().send_password_reset_email(user.email, reset_url)

    def reset_password(self, payload: ResetPasswordRequest, ip_address: Optional[str] = None) -> None:
        token_hash = hash_opaque_token(payload.token.strip())
        row = self.repo.db.scalar(
            select(UserToken).where(
                UserToken.token_hash == token_hash,
                UserToken.purpose == "reset_password",
            )
        )
        now = utc_now()
        if row is None or row.used_at is not None or _ensure_utc(row.expires_at) <= now:
            raise AppException(
                message="Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
                code="INVALID_OR_EXPIRED_TOKEN",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        user = self.repo.get_by_id(row.user_id)
        if user is None or not user.is_active:
            raise AppException(
                message="Tài khoản không khả dụng.",
                code="ACCOUNT_DISABLED",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        user.password_hash = hash_password(payload.new_password)
        user.token_version += 1
        row.used_at = now
        self.repo.db.add(
            AuditLog(
                actor_user_id=user.id,
                action="password_reset_completed",
                resource_type="user",
                resource_id=str(user.id),
                ip_address=ip_address,
            )
        )
        self.repo.db.commit()

    def verify_email(self, raw_token: str, ip_address: Optional[str] = None) -> UserProfileResponse:
        token_hash = hash_opaque_token(raw_token.strip())
        row = self.repo.db.scalar(
            select(UserToken).where(
                UserToken.token_hash == token_hash,
                UserToken.purpose == "verify_email",
            )
        )
        now = utc_now()
        if row is None or row.used_at is not None or _ensure_utc(row.expires_at) <= now:
            raise AppException(
                message="Liên kết xác minh email không hợp lệ hoặc đã hết hạn.",
                code="INVALID_OR_EXPIRED_TOKEN",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        user = self.repo.get_by_id(row.user_id)
        if user is None:
            raise AppException(
                message="Không tìm thấy tài khoản tương ứng.",
                code="USER_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        user.is_verified = True
        user.verified_at = now
        row.used_at = now
        self.repo.db.add(
            AuditLog(
                actor_user_id=user.id,
                action="email_verified",
                resource_type="user",
                resource_id=str(user.id),
                ip_address=ip_address,
            )
        )
        self.repo.db.commit()
        return _to_user_profile(user)

    def resend_verification(self, user: User) -> None:
        if user.is_verified:
            raise AppException(
                message="Email của bạn đã được xác minh trước đó.",
                code="EMAIL_ALREADY_VERIFIED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        self._issue_and_send_verification(user)
        self.repo.db.commit()

    def get_profile_detail(self, user: User) -> UserProfileDetailResponse:
        base = _to_user_profile(user)
        total_jobs = int(
            self.repo.db.scalar(
                select(func.count(ProcessingJob.id)).where(ProcessingJob.owner_user_id == user.id)
            )
            or 0
        )
        total_files = int(
            self.repo.db.scalar(
                select(func.count(StoredFile.id)).where(
                    StoredFile.owner_user_id == user.id,
                    StoredFile.deleted_at.is_(None),
                )
            )
            or 0
        )
        storage_used = int(
            self.repo.db.scalar(
                select(func.coalesce(func.sum(StoredFile.size_bytes), 0)).where(
                    StoredFile.owner_user_id == user.id,
                    StoredFile.deleted_at.is_(None),
                )
            )
            or 0
        )
        return UserProfileDetailResponse(
            **base.model_dump(),
            total_jobs=total_jobs,
            total_files=total_files,
            storage_used_bytes=storage_used,
        )

    def update_profile(self, user: User, payload: UpdateProfileRequest) -> UserProfileDetailResponse:
        user.full_name = payload.full_name.strip()
        self.repo.db.add(
            AuditLog(
                actor_user_id=user.id,
                action="profile_updated",
                resource_type="user",
                resource_id=str(user.id),
                details_json={"full_name": user.full_name},
            )
        )
        self.repo.db.commit()
        return self.get_profile_detail(user)

    def change_password(
        self, user: User, payload: ChangePasswordRequest, ip_address: Optional[str] = None
    ) -> AuthTokenResponse:
        if not verify_password(payload.current_password, user.password_hash):
            raise AppException(
                message="Mật khẩu hiện tại không chính xác.",
                code="INVALID_CURRENT_PASSWORD",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        user.password_hash = hash_password(payload.new_password)
        user.token_version += 1
        self.repo.db.add(
            AuditLog(
                actor_user_id=user.id,
                action="password_changed",
                resource_type="user",
                resource_id=str(user.id),
                ip_address=ip_address,
            )
        )
        self.repo.db.commit()
        profile = _to_user_profile(user)
        token = create_access_token(
            subject=str(user.id),
            roles=profile.roles,
            token_version=user.token_version,
        )
        return AuthTokenResponse(
            access_token=token,
            expires_in_minutes=self.settings.access_token_expire_minutes,
            user=profile,
        )

    def get_or_create_guest_session(
        self,
        existing_raw_token: Optional[str],
        ip_address: Optional[str],
        user_agent: Optional[str],
    ) -> tuple[GuestSessionResponse, Optional[str]]:
        """Kiểm tra phiên khách hiện có hoặc khởi tạo phiên khách mới lưu DB."""
        now = utc_now()
        if existing_raw_token:
            token_hash = hash_opaque_token(existing_raw_token)
            existing = self.repo.get_guest_session_by_token_hash(token_hash)
            if existing is not None:
                expires_at = (
                    existing.expires_at
                    if existing.expires_at.tzinfo is not None
                    else existing.expires_at.replace(tzinfo=now.tzinfo)
                )
                if expires_at > now:
                    remaining = max(0, existing.daily_limit - existing.daily_usage_count)
                    return (
                        GuestSessionResponse(
                            guest_session_id=existing.id,
                            daily_usage_count=existing.daily_usage_count,
                            daily_limit=existing.daily_limit,
                            remaining_quota=remaining,
                            expires_at=expires_at,
                        ),
                        None,
                    )

        raw_token = generate_guest_token()
        token_hash = hash_opaque_token(raw_token)
        expires_at = now + timedelta(hours=self.settings.guest_session_expire_hours)
        created: GuestSession = self.repo.create_guest_session(
            token_hash=token_hash,
            expires_at=expires_at,
            daily_limit=self.settings.guest_daily_limit,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        return (
            GuestSessionResponse(
                guest_session_id=created.id,
                daily_usage_count=created.daily_usage_count,
                daily_limit=created.daily_limit,
                remaining_quota=created.daily_limit,
                expires_at=expires_at,
                session_token=raw_token,
            ),
            raw_token,
        )
