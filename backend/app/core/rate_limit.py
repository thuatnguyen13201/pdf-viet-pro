from __future__ import annotations

import ipaddress
import threading
import time
from typing import Optional

from fastapi import Request, status

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.core.redis_client import get_redis_manager

# Giới hạn mỗi phút theo từng nhóm endpoint nhạy cảm
RATE_LIMIT_POLICIES: dict[str, tuple[int, int]] = {
    "login": (10, 60),
    "register": (5, 60),
    "forgot_password": (5, 60),
    "email_verification": (5, 60),
    "upload": (30, 60),
    "ocr": (15, 60),
    "ai": (20, 60),
    "batch": (15, 60),
    "download": (60, 60),
    "admin": (60, 60),
}

_memory_lock = threading.Lock()
_memory_counters: dict[str, tuple[int, float]] = {}


def extract_trusted_client_ip(request: Request) -> str:
    """Chỉ tin cậy X-Forwarded-For nếu kết nối đến từ trusted proxy (tránh giả mạo IP)."""
    settings = get_settings()
    peer_host = request.client.host if request.client else "127.0.0.1"
    is_trusted = False
    try:
        peer_ip = ipaddress.ip_address(peer_host)
        is_trusted = any(peer_ip in net for net in settings.trusted_proxy_networks)
    except ValueError:
        is_trusted = False

    if is_trusted:
        forwarded = request.headers.get("X-Forwarded-For", "").strip()
        if forwarded:
            # Đọc từ phải sang trái, bỏ qua các proxy tin cậy để chống giả mạo X-Forwarded-For
            parts = [p.strip() for p in forwarded.split(",") if p.strip()]
            for candidate in reversed(parts):
                try:
                    ip_obj = ipaddress.ip_address(candidate)
                except ValueError:
                    continue
                if not any(ip_obj in net for net in settings.trusted_proxy_networks):
                    return candidate
            if parts:
                try:
                    ipaddress.ip_address(parts[-1])
                    return parts[-1]
                except ValueError:
                    pass
        real_ip = request.headers.get("X-Real-IP", "").strip()
        if real_ip:
            try:
                ipaddress.ip_address(real_ip)
                return real_ip
            except ValueError:
                pass

    return peer_host


def _check_memory_bucket(key: str, limit: int, window_seconds: int) -> tuple[bool, int]:
    now = time.time()
    with _memory_lock:
        count, expires_at = _memory_counters.get(key, (0, now + window_seconds))
        if now >= expires_at:
            count = 0
            expires_at = now + window_seconds
        count += 1
        _memory_counters[key] = (count, expires_at)
        ttl = max(1, int(expires_at - now))
        return count <= limit, ttl


def enforce_rate_limit(
    request: Request,
    bucket: str,
    actor_key: Optional[str] = None,
) -> None:
    """Áp dụng rate limiting qua Redis (có fallback bộ nhớ khi test cục bộ)."""
    settings = get_settings()
    if not settings.rate_limit_enabled:
        return

    limit, window_seconds = RATE_LIMIT_POLICIES.get(
        bucket, (settings.rate_limit_requests_per_minute, 60)
    )
    client_ip = extract_trusted_client_ip(request)
    identity = f"{client_ip}:{actor_key}" if actor_key else client_ip
    redis_key = f"rl:{bucket}:{identity}"

    allowed = True
    retry_after = window_seconds
    try:
        client = get_redis_manager().get_client()
        count = int(client.incr(redis_key))
        if count == 1:
            client.expire(redis_key, window_seconds)
        ttl = int(client.ttl(redis_key) or window_seconds)
        retry_after = max(1, ttl)
        allowed = count <= limit
    except Exception:
        allowed, retry_after = _check_memory_bucket(redis_key, limit, window_seconds)

    if not allowed:
        raise AppException(
            message=f"Bạn thao tác quá nhanh. Vui lòng thử lại sau {retry_after} giây.",
            code="RATE_LIMIT_EXCEEDED",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            details={"retry_after_seconds": retry_after, "bucket": bucket},
        )


def reset_memory_rate_limits() -> None:
    """Dùng cho unit test đặt lại bộ đếm rate limit trong bộ nhớ."""
    with _memory_lock:
        _memory_counters.clear()


def rate_limit_dependency(bucket: str):
    """Tạo FastAPI dependency cho từng nhóm endpoint."""

    def _dep(request: Request) -> None:
        enforce_rate_limit(request=request, bucket=bucket)

    return _dep
