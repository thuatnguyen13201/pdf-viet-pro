from __future__ import annotations

import io
import json

from fastapi.testclient import TestClient
from PIL import Image

from app.api.v1.pdf import get_storage
from app.main import app
from app.services.storage_service import InMemoryStorageBackend


def _make_png_bytes(width: int = 120, height: int = 60) -> bytes:
    img = Image.new("RGBA", (width, height), (15, 76, 129, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_image_studio_history_and_signature_vault(client: TestClient) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        # 1. Đăng ký thành viên
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "studio@pdfviet.vn",
                "password": "StudioPassword@2026",
                "full_name": "Image Studio User",
            },
        )
        assert reg.status_code == 201

        png_bytes = _make_png_bytes()

        # 2. Ghi nhận lịch sử xử lý Image Studio
        rec = client.post(
            "/api/v1/image-studio/history",
            data={
                "tool_slug": "image-sharpen",
                "action_summary": "Làm nét ảnh: document.jpg",
                "metadata_json": json.dumps({"preset": "sharp", "upscale_2x": True}),
            },
            files={"output_image": ("document_sac_net.png", png_bytes, "image/png")},
        )
        assert rec.status_code == 200
        rdata = rec.json()["data"]
        assert rdata["download_url"]
        dl = client.get(rdata["download_url"])
        assert dl.status_code == 200 and dl.content.startswith(b"\x89PNG")

        # Kiểm tra lịch sử tổng có ghi nhận
        hist = client.get("/api/v1/history")
        assert hist.status_code == 200
        assert any(item["tool_slug"] == "image-sharpen" for item in hist.json()["data"])

        # 3. Lưu chữ ký vào Kho Chữ ký của tôi
        save_sig = client.post(
            "/api/v1/signatures",
            data={"name": "Chữ ký Giám đốc"},
            files={"file": ("chu_ky.png", png_bytes, "image/png")},
        )
        assert save_sig.status_code == 201
        sig = save_sig.json()["data"]
        assert sig["width"] == 120 and sig["height"] == 60

        sig_dl = client.get(sig["image_url"])
        assert sig_dl.status_code == 200

        # Reject fake non-image signature
        bad_sig = client.post(
            "/api/v1/signatures",
            data={"name": "Fake"},
            files={"file": ("fake.png", b"not-an-image", "image/png")},
        )
        assert bad_sig.status_code == 400

        # List + Delete signature
        lst = client.get("/api/v1/signatures")
        assert lst.status_code == 200
        assert len(lst.json()["data"]) == 1

        del_res = client.delete(f"/api/v1/signatures/{sig['id']}")
        assert del_res.status_code == 200
        assert client.get("/api/v1/signatures").json()["data"] == []
    finally:
        app.dependency_overrides.pop(get_storage, None)
