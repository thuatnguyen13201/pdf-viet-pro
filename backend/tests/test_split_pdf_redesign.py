from __future__ import annotations

import io
import json
import zipfile

import pymupdf
from fastapi.testclient import TestClient

from app.api.v1.pdf import get_storage
from app.main import app
from app.services.storage_service import InMemoryStorageBackend


def _build_numbered_pdf_bytes(num_pages: int = 10) -> bytes:
    doc = pymupdf.open()
    try:
        for i in range(1, num_pages + 1):
            page = doc.new_page()
            page.insert_text((72, 72), f"Trang {i} - PDF VIET PRO")
        return doc.tobytes()
    finally:
        doc.close()


def test_split_pdf_preview_and_all_four_modes(client: TestClient) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        guest = client.post("/api/v1/auth/guest")
        assert guest.status_code == 200

        raw_pdf = _build_numbered_pdf_bytes(10)

        # 1. Preview-info & PNG thumbnail page rendering
        prev = client.post(
            "/api/v1/pdf/preview-info",
            files={"file": ("hop-dong-10-trang.pdf", raw_pdf, "application/pdf")},
        )
        assert prev.status_code == 200
        pdata = prev.json()["data"]
        assert pdata["filename"] == "hop-dong-10-trang.pdf"
        assert pdata["page_count"] == 10
        assert pdata["size_bytes"] == len(raw_pdf)
        file_id = pdata["file_id"]
        preview_token = pdata["preview_token"]

        page_png = client.get(f"/api/v1/pdf/preview/{file_id}/page/3?token={preview_token}")
        assert page_png.status_code == 200
        assert page_png.headers["content-type"] == "image/png"
        assert page_png.content.startswith(b"\x89PNG")

        # 2. Mode ranges: 1-5 and 6-10
        r_ranges = client.post(
            "/api/v1/pdf/split",
            data={
                "mode": "ranges",
                "ranges_json": json.dumps([{"from_page": 1, "to_page": 5}, {"from_page": 6, "to_page": 10}]),
                "output_prefix": "bao_cao",
                "compress": "true",
                "file_id": file_id,
                "preview_token": preview_token,
            },
        )
        assert r_ranges.status_code == 200
        d1 = r_ranges.json()["data"]
        assert len(d1["output_files"]) == 2
        assert d1["output_files"][0]["page_count"] == 5
        assert d1["output_files"][1]["page_count"] == 5
        assert d1["zip_download_url"]

        dl_part1 = client.get(d1["output_files"][0]["download_url"])
        assert dl_part1.status_code == 200
        check_doc = pymupdf.open(stream=dl_part1.content, filetype="pdf")
        assert check_doc.page_count == 5
        assert "Trang 1" in check_doc[0].get_text()
        check_doc.close()

        dl_zip = client.get(d1["zip_download_url"])
        assert dl_zip.status_code == 200
        with zipfile.ZipFile(io.BytesIO(dl_zip.content), "r") as zf:
            assert len(zf.namelist()) == 2

        # 3. Mode each_page với exclude_pages="2, 9-10" -> 7 files
        r_each = client.post(
            "/api/v1/pdf/split",
            data={
                "mode": "each_page",
                "exclude_pages": "2, 9-10",
                "file_id": file_id,
                "preview_token": preview_token,
            },
        )
        assert r_each.status_code == 200
        d2 = r_each.json()["data"]
        assert len(d2["output_files"]) == 7

        # 4. Mode custom: "1-3, 5" -> 2 files
        r_custom = client.post(
            "/api/v1/pdf/split",
            data={
                "mode": "custom",
                "custom_range": "1-3, 5",
                "file_id": file_id,
                "preview_token": preview_token,
            },
        )
        assert r_custom.status_code == 200
        d3 = r_custom.json()["data"]
        assert len(d3["output_files"]) == 2
        assert d3["output_files"][0]["page_count"] == 3
        assert d3["output_files"][1]["page_count"] == 1

        # 5. Mode fixed_group: pages_per_file=4 on 10 pages -> 3 files (4, 4, 2)
        r_group = client.post(
            "/api/v1/pdf/split",
            data={
                "mode": "fixed_group",
                "pages_per_file": "4",
                "file_id": file_id,
                "preview_token": preview_token,
            },
        )
        assert r_group.status_code == 200
        d4 = r_group.json()["data"]
        assert [f["page_count"] for f in d4["output_files"]] == [4, 4, 2]

        # 6. Validation errors: out of range (page 99 > 10) & corrupted file
        r_oob = client.post(
            "/api/v1/pdf/split",
            data={
                "mode": "ranges",
                "ranges_json": json.dumps([{"from_page": 1, "to_page": 99}]),
                "file_id": file_id,
                "preview_token": preview_token,
            },
        )
        assert r_oob.status_code == 400
        assert r_oob.json()["error"]["code"] == "PAGE_OUT_OF_RANGE"

        r_bad = client.post(
            "/api/v1/pdf/preview-info",
            files={"file": ("broken.pdf", b"not-a-pdf-binary", "application/pdf")},
        )
        assert r_bad.status_code == 400

        # 7. Lịch sử xử lý được ghi nhận đầy đủ
        hist = client.get("/api/v1/history")
        assert hist.status_code == 200
        assert len(hist.json()["data"]) >= 4

        # 8. So sánh PDF thực tế (/api/v1/pdf/compare)
        doc_b = pymupdf.open()
        p1 = doc_b.new_page()
        p1.insert_text((72, 72), "Trang 1 - PDF VIET PRO")
        p2 = doc_b.new_page()
        p2.insert_text((72, 72), "Trang 2 - NOI DUNG MOI DA THAY DOI")
        pdf_b = doc_b.tobytes()
        doc_b.close()

        cmp_res = client.post(
            "/api/v1/pdf/compare",
            files=[
                ("file_a", ("ban_goc.pdf", raw_pdf, "application/pdf")),
                ("file_b", ("ban_sua.pdf", pdf_b, "application/pdf")),
            ],
        )
        assert cmp_res.status_code == 200
        cdata = cmp_res.json()["data"]
        assert cdata["total_pages_a"] == 10
        assert cdata["total_pages_b"] == 2
        assert cdata["changed_pages_count"] >= 9
        dl_rep = client.get(cdata["report_download_url"])
        assert dl_rep.status_code == 200
        assert dl_rep.content.lstrip().startswith(b"%PDF-")
    finally:
        app.dependency_overrides.pop(get_storage, None)
