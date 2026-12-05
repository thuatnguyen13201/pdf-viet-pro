from __future__ import annotations

from fastapi.testclient import TestClient

from app.core import redis_client


class _FakeRedisManager:
    def __init__(self, ok: bool) -> None:
        self._ok = ok

    def ping(self) -> tuple[bool, str]:
        if self._ok:
            return True, "Kết nối Redis bình thường"
        return False, "Không thể kết nối Redis: ConnectionError"


def test_health_ok_when_db_and_redis_healthy(client: TestClient, monkeypatch) -> None:
    monkeypatch.setattr(redis_client, "get_redis_manager", lambda: _FakeRedisManager(True))
    from app.services import health_service

    monkeypatch.setattr(health_service, "get_redis_manager", lambda: _FakeRedisManager(True))

    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["components"]["database"]["status"] == "ok"
    assert body["components"]["redis"]["status"] == "ok"


def test_health_degraded_when_redis_unavailable(client: TestClient, monkeypatch) -> None:
    from app.services import health_service

    monkeypatch.setattr(health_service, "get_redis_manager", lambda: _FakeRedisManager(False))

    res = client.get("/api/v1/health")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "degraded"
    assert body["components"]["database"]["status"] == "ok"
    assert body["components"]["redis"]["status"] == "error"
