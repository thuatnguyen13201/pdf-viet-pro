from __future__ import annotations

import hmac
import secrets
from urllib.parse import urlparse

from fastapi import Request, Response, status
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import get_settings

_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def generate_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def set_csrf_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=token,
        httponly=False,  # Double-submit: Frontend đọc cookie và gửi lại qua X-CSRF-Token
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.guest_session_expire_hours * 3600,
        path="/",
    )


def _is_allowed_origin(origin_or_referer: str, allowed_origins: list[str]) -> bool:
    parsed = urlparse(origin_or_referer)
    if not parsed.scheme or not parsed.netloc:
        return False
    origin = f"{parsed.scheme}://{parsed.netloc}".lower()
    return origin in {o.lower() for o in allowed_origins}


class CSRFDoubleSubmitMiddleware(BaseHTTPMiddleware):
    """Bảo vệ các request ghi dữ liệu bằng Double-Submit Cookie + kiểm tra Origin/Referer."""

    async def dispatch(self, request: Request, call_next):
        settings = get_settings()
        if not settings.csrf_enabled or request.method.upper() in _SAFE_METHODS:
            return await call_next(request)

        path = request.url.path
        if not path.startswith(settings.api_v1_prefix):
            return await call_next(request)

        # Kiểm tra Origin/Referer nếu request xuất phát từ trình duyệt
        origin_header = request.headers.get("Origin") or request.headers.get("Referer")
        if origin_header and not _is_allowed_origin(origin_header, settings.cors_origins_list):
            return JSONResponse(
                status_code=status.HTTP_403_FORBIDDEN,
                content={
                    "success": False,
                    "error": {
                        "code": "CSRF_ORIGIN_FORBIDDEN",
                        "message": "Nguồn gốc yêu cầu (Origin) không được phép.",
                        "details": {},
                    },
                },
            )

        has_session_cookie = bool(
            request.cookies.get("pdfviet_access_token")
            or request.cookies.get("pdfviet_guest_token")
            or request.cookies.get(settings.csrf_cookie_name)
        )
        has_bearer = (request.headers.get("Authorization") or "").lower().startswith("bearer ")

        # Nếu có cookie phiên/CSRF hoặc đến từ trình duyệt (Origin) -> bắt buộc khớp cặp CSRF
        if has_session_cookie or (origin_header and not has_bearer):
            cookie_token = (request.cookies.get(settings.csrf_cookie_name) or "").strip()
            header_token = (request.headers.get(settings.csrf_header_name) or "").strip()
            if not cookie_token or not header_token or not hmac.compare_digest(cookie_token, header_token):
                return JSONResponse(
                    status_code=status.HTTP_403_FORBIDDEN,
                    content={
                        "success": False,
                        "error": {
                            "code": "CSRF_VALIDATION_FAILED",
                            "message": "Xác thực CSRF thất bại. Vui lòng tải lại trang và thử lại.",
                            "details": {},
                        },
                    },
                )

        return await call_next(request)
