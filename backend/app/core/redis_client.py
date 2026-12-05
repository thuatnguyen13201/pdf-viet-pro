from __future__ import annotations

from typing import Optional

import redis

from app.core.config import get_settings


class RedisManager:
    """Quản lý kết nối Redis cho cache, rate limit và kiểm tra sức khỏe hệ thống."""

    def __init__(self, url: str) -> None:
        self._url = url
        self._client: Optional[redis.Redis] = None

    def get_client(self) -> redis.Redis:
        if self._client is None:
            self._client = redis.Redis.from_url(
                self._url,
                decode_responses=True,
                socket_connect_timeout=2,
                socket_timeout=2,
            )
        return self._client

    def ping(self) -> tuple[bool, str]:
        try:
            client = self.get_client()
            if client.ping():
                return True, "Kết nối Redis bình thường"
            return False, "Redis không phản hồi PING"
        except Exception as exc:
            return False, f"Không thể kết nối Redis: {type(exc).__name__}"


_redis_manager: Optional[RedisManager] = None


def get_redis_manager() -> RedisManager:
    global _redis_manager
    if _redis_manager is None:
        settings = get_settings()
        _redis_manager = RedisManager(settings.redis_url)
    return _redis_manager
