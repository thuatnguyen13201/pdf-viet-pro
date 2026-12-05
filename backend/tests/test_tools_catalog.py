from __future__ import annotations

from fastapi.testclient import TestClient


def test_tools_catalog_has_48_tools_across_7_categories(client: TestClient) -> None:
    res = client.get("/api/v1/tools")
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["total_tools"] == 48
    assert len(data["categories"]) == 7
    assert data["active_tools"] == 48  # Đầy đủ 48/48 công cụ hoạt động thực tế
