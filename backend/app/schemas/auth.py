from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=150)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    remember_me: bool = False


class UserProfileResponse(BaseModel):
    id: uuid.UUID
    email: EmailStr
    full_name: str
    avatar_url: Optional[str] = None
    auth_provider: str = "local"
    is_verified: bool
    verified_at: Optional[datetime] = None
    is_active: bool
    roles: list[str]
    created_at: datetime
    last_login_at: Optional[datetime] = None


class GoogleOAuthStartRequest(BaseModel):
    next_path: Optional[str] = "/ai-pdf"
    redirect_origin: Optional[str] = None


class GoogleOAuthStartResponse(BaseModel):
    authorization_url: str
    expires_in_seconds: int = 600


class GoogleOAuthCallbackRequest(BaseModel):
    code: str = Field(min_length=1, max_length=2048)
    state: str = Field(min_length=10, max_length=512)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)


class UpdateProfileRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class UserProfileDetailResponse(UserProfileResponse):
    total_jobs: int = 0
    total_files: int = 0
    storage_used_bytes: int = 0


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    user: UserProfileResponse


class GoogleOAuthCallbackResponse(AuthTokenResponse):
    next_path: str = "/ai-pdf"
    is_new_user: bool = False


class GuestSessionResponse(BaseModel):
    guest_session_id: uuid.UUID
    daily_usage_count: int
    daily_limit: int
    remaining_quota: int
    expires_at: datetime
    session_token: Optional[str] = None
