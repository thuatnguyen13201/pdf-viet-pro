from __future__ import annotations

import uuid
from typing import Optional

from fastapi import Cookie, Depends, Header, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import AppException
from app.core.rate_limit import extract_trusted_client_ip
from app.core.security import decode_token, hash_opaque_token, utc_now
from app.models.user import GuestSession, User
from app.repositories.user_repo import UserRepository

ACCESS_COOKIE_NAME = "pdfviet_access_token"
GUEST_COOKIE_NAME = "pdfviet_guest_token"


def get_user_repo(db: Session = Depends(get_db)) -> UserRepository:
    return UserRepository(db)


def get_optional_current_user(
    authorization: Optional[str] = Header(default=None),
    access_cookie: Optional[str] = Cookie(default=None, alias=ACCESS_COOKIE_NAME),
    repo: UserRepository = Depends(get_user_repo),
) -> Optional[User]:
    raw_token: Optional[str] = None
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
    elif access_cookie:
        raw_token = access_cookie.strip()

    if not raw_token:
        return None

    payload = decode_token(raw_token)
    if not payload or payload.get("type") != "access":
        return None

    sub = payload.get("sub")
    if not sub:
        return None
    try:
        user_id = uuid.UUID(sub)
    except ValueError:
        return None

    user = repo.get_by_id(user_id)
    if user is None or not user.is_active:
        return None
    if int(payload.get("ver", 1)) != int(user.token_version):
        return None
    return user


def require_current_user(
    user: Optional[User] = Depends(get_optional_current_user),
) -> User:
    if user is None:
        raise AppException(
            message="Vui lòng đăng nhập để sử dụng chức năng này.",
            code="AUTHENTICATION_REQUIRED",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    return user


def require_admin(
    user: User = Depends(require_current_user),
) -> User:
    roles = {ur.role.name for ur in user.user_roles if ur.role is not None}
    if "admin" not in roles:
        raise AppException(
            message="Bạn không có quyền quản trị viên để thực hiện thao tác này.",
            code="ADMIN_REQUIRED",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    return user


def get_optional_guest_session(
    x_guest_token: Optional[str] = Header(default=None, alias="X-Guest-Token"),
    guest_cookie: Optional[str] = Cookie(default=None, alias=GUEST_COOKIE_NAME),
    repo: UserRepository = Depends(get_user_repo),
) -> Optional[GuestSession]:
    raw_token = (x_guest_token or guest_cookie or "").strip()
    if not raw_token:
        return None
    session = repo.get_guest_session_by_token_hash(hash_opaque_token(raw_token))
    if session is None:
        return None
    now = utc_now()
    expires_at = (
        session.expires_at
        if session.expires_at.tzinfo is not None
        else session.expires_at.replace(tzinfo=now.tzinfo)
    )
    if expires_at <= now:
        return None
    return session


def get_client_ip(request: Request) -> Optional[str]:
    return extract_trusted_client_ip(request)
