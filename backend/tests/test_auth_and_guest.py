from __future__ import annotations

from fastapi.testclient import TestClient


def test_register_login_me_and_logout_flow(client: TestClient) -> None:
    # Đăng ký thành viên mới
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "nguoidung@pdfviet.vn",
            "password": "MatKhauManh@2026",
            "full_name": "Nguyễn Văn An",
        },
    )
    assert reg_res.status_code == 201
    reg_body = reg_res.json()
    assert reg_body["success"] is True
    token = reg_body["data"]["access_token"]
    assert reg_body["data"]["user"]["email"] == "nguoidung@pdfviet.vn"
    assert "member" in reg_body["data"]["user"]["roles"]

    # Trùng email -> 409
    dup_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "nguoidung@pdfviet.vn",
            "password": "MatKhauManh@2026",
            "full_name": "Nguyễn Văn An",
        },
    )
    assert dup_res.status_code == 409

    # Sai mật khẩu -> 401
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "nguoidung@pdfviet.vn", "password": "SaiMatKhau"},
    )
    assert bad_login.status_code == 401

    # Đăng nhập thành công
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "nguoidung@pdfviet.vn", "password": "MatKhauManh@2026"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["data"]["access_token"]

    # Gọi /me với Bearer token
    me_res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["data"]["full_name"] == "Nguyễn Văn An"

    # Đăng xuất
    logout_res = client.post("/api/v1/auth/logout")
    assert logout_res.status_code == 200
    assert logout_res.json()["data"]["logged_out"] is True


def test_guest_session_init_and_reuse(client: TestClient) -> None:
    res1 = client.post("/api/v1/auth/guest")
    assert res1.status_code == 200
    data1 = res1.json()["data"]
    assert data1["daily_usage_count"] == 0
    assert data1["daily_limit"] == 5
    guest_token = data1["session_token"]
    assert guest_token

    # Tái sử dụng cùng session qua header X-Guest-Token
    res2 = client.post(
        "/api/v1/auth/guest",
        headers={"X-Guest-Token": guest_token},
    )
    assert res2.status_code == 200
    data2 = res2.json()["data"]
    assert data2["guest_session_id"] == data1["guest_session_id"]
    assert data2["session_token"] is None
