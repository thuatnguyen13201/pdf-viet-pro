from __future__ import annotations

import io
import json
import zipfile

import pymupdf
from fastapi.testclient import TestClient
from PIL import Image

from app.api.v1.pdf import get_storage
from app.main import app
from app.services.storage_service import InMemoryStorageBackend


def _make_pdf_with_pages(texts: list[str]) -> bytes:
    doc = pymupdf.open()
    try:
        for t in texts:
            page = doc.new_page()
            page.insert_htmlbox(
                pymupdf.Rect(40, 40, 520, 200),
                f"<div style='font-family:sans-serif;font-size:14px;'>{t}</div>",
            )
        return doc.tobytes()
    finally:
        doc.close()


def _make_image_bytes(fmt: str) -> bytes:
    img = Image.new("RGB", (120, 90), color=(23, 105, 210))
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def test_pdf_tools_end_to_end_and_verify_outputs(client: TestClient) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        guest_token = client.post("/api/v1/auth/guest").json()["data"]["session_token"]
        headers = {"X-Guest-Token": guest_token}

        pdf_two_pages = _make_pdf_with_pages(["Trang một Tiếng Việt", "SECRET_CCCD_999999"])
        pdf_one_page = _make_pdf_with_pages(["Trang ba"])

        # 1. Ghép PDF (merge-pdf) + tải về + kiểm tra bằng PyMuPDF
        merge_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "merge-pdf", "options_json": "{}"},
            files=[
                ("files", ("file1.pdf", pdf_two_pages, "application/pdf")),
                ("files", ("file2.pdf", pdf_one_page, "application/pdf")),
            ],
        )
        assert merge_res.status_code == 200
        merge_data = merge_res.json()["data"]
        assert merge_data["output_page_count"] == 3

        dl = client.get(merge_data["download_url"])
        assert dl.status_code == 200
        merged_doc = pymupdf.open(stream=dl.content, filetype="pdf")
        assert merged_doc.page_count == 3
        merged_doc.close()

        # Kiểm tra không cho phép tải không có quyền / token
        client.cookies.clear()
        unauth_dl = client.get(f"/api/v1/files/{merge_data['output_file_id']}/download")
        assert unauth_dl.status_code == 403

        # 2. Tách từng trang (split-each-page) -> ZIP chứa 2 PDF hợp lệ
        split_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "split-each-page", "options_json": "{}"},
            files=[("files", ("goc.pdf", pdf_two_pages, "application/pdf"))],
        )
        assert split_res.status_code == 200
        split_dl = client.get(split_res.json()["data"]["download_url"])
        with zipfile.ZipFile(io.BytesIO(split_dl.content)) as zf:
            names = zf.namelist()
            assert len(names) == 2
            for name in names:
                part_doc = pymupdf.open(stream=zf.read(name), filetype="pdf")
                assert part_doc.page_count == 1
                part_doc.close()

        # 3. Xoay trang (rotate-page-pdf) & Đánh số trang (page-numbers-pdf)
        rot_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={
                "tool_slug": "rotate-page-pdf",
                "options_json": json.dumps({"angle": 90, "page_range": "1"}),
            },
            files=[("files", ("xoay.pdf", pdf_two_pages, "application/pdf"))],
        )
        assert rot_res.status_code == 200
        rot_doc = pymupdf.open(
            stream=client.get(rot_res.json()["data"]["download_url"]).content, filetype="pdf"
        )
        assert rot_doc[0].rotation == 90
        assert rot_doc[1].rotation == 0
        rot_doc.close()

        num_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "page-numbers-pdf", "options_json": "{}"},
            files=[("files", ("so.pdf", pdf_two_pages, "application/pdf"))],
        )
        assert num_res.status_code == 200
        num_doc = pymupdf.open(
            stream=client.get(num_res.json()["data"]["download_url"]).content, filetype="pdf"
        )
        assert "Trang 1 / 2" in num_doc[0].get_text()
        num_doc.close()

        # 4. Che nội dung nhạy cảm THỰC SỰ (redact-pdf)
        redact_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={
                "tool_slug": "redact-pdf",
                "options_json": json.dumps({"keyword": "SECRET_CCCD_999999"}),
            },
            files=[("files", ("nhaycam.pdf", pdf_two_pages, "application/pdf"))],
        )
        assert redact_res.status_code == 200
        redact_doc = pymupdf.open(
            stream=client.get(redact_res.json()["data"]["download_url"]).content, filetype="pdf"
        )
        assert "SECRET_CCCD_999999" not in redact_doc[1].get_text()
        redact_doc.close()

        # Lượt thứ 6 của phiên khách bị chặn theo hạn mức 5 lượt/ngày
        quota_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "compress-light", "options_json": "{}"},
            files=[("files", ("vuot.pdf", pdf_one_page, "application/pdf"))],
        )
        assert quota_res.status_code == 429

        # Đăng ký thành viên để kiểm tra các công cụ tiếp theo không bị giới hạn 5 lượt của khách
        client.cookies.clear()
        reg_res = client.post(
            "/api/v1/auth/register",
            json={
                "email": "pdftest@pdfviet.vn",
                "password": "TestPassword@2026",
                "full_name": "PDF Tester",
            },
        )
        assert reg_res.status_code == 201
        member_headers = {"Authorization": f"Bearer {reg_res.json()['data']['access_token']}"}
        headers = member_headers

        # 5. Đặt mật khẩu (protect-pdf) & Mở khóa (unlock-pdf)
        prot_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={
                "tool_slug": "protect-pdf",
                "options_json": json.dumps({"password": "MatKhau@123"}),
            },
            files=[("files", ("mat.pdf", pdf_one_page, "application/pdf"))],
        )
        assert prot_res.status_code == 200
        prot_bytes = client.get(prot_res.json()["data"]["download_url"]).content
        locked_doc = pymupdf.open(stream=prot_bytes, filetype="pdf")
        assert bool(locked_doc.needs_pass) is True
        locked_doc.close()

        # Sai mật khẩu -> 400
        bad_unlock = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "unlock-pdf", "options_json": json.dumps({"password": "sai"})},
            files=[("files", ("locked.pdf", prot_bytes, "application/pdf"))],
        )
        assert bad_unlock.status_code == 400

        # Đúng mật khẩu -> mở khóa đọc được bình thường
        ok_unlock = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={
                "tool_slug": "unlock-pdf",
                "options_json": json.dumps({"password": "MatKhau@123"}),
            },
            files=[("files", ("locked.pdf", prot_bytes, "application/pdf"))],
        )
        assert ok_unlock.status_code == 200
        unlocked_doc = pymupdf.open(
            stream=client.get(ok_unlock.json()["data"]["download_url"]).content, filetype="pdf"
        )
        assert not unlocked_doc.needs_pass
        assert "Trang ba" in unlocked_doc[0].get_text()
        unlocked_doc.close()

        # 6. Nén PDF (compress-medium) & PDF sang JPG & JPG sang PDF & TXT sang PDF
        comp_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "compress-medium", "options_json": "{}"},
            files=[("files", ("nen.pdf", pdf_two_pages, "application/pdf"))],
        )
        assert comp_res.status_code == 200
        assert "size_reduced" in comp_res.json()["data"]

        jpg_zip_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "pdf-to-jpg", "options_json": json.dumps({"dpi": 100})},
            files=[("files", ("anh.pdf", pdf_one_page, "application/pdf"))],
        )
        assert jpg_zip_res.status_code == 200
        jpg_zip = client.get(jpg_zip_res.json()["data"]["download_url"]).content
        with zipfile.ZipFile(io.BytesIO(jpg_zip)) as zf:
            img_bytes = zf.read(zf.namelist()[0])
            with Image.open(io.BytesIO(img_bytes)) as im:
                assert im.format == "JPEG"

        jpg_to_pdf_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "jpg-to-pdf", "options_json": "{}"},
            files=[("files", ("pic.jpg", _make_image_bytes("JPEG"), "image/jpeg"))],
        )
        assert jpg_to_pdf_res.status_code == 200
        j2p_doc = pymupdf.open(
            stream=client.get(jpg_to_pdf_res.json()["data"]["download_url"]).content, filetype="pdf"
        )
        assert j2p_doc.page_count == 1
        j2p_doc.close()

        txt_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "txt-to-pdf", "options_json": "{}"},
            files=[("files", ("ghichu.txt", "Nội dung tiếng Việt UTF-8".encode("utf-8"), "text/plain"))],
        )
        assert txt_res.status_code == 200
        txt_doc = pymupdf.open(
            stream=client.get(txt_res.json()["data"]["download_url"]).content, filetype="pdf"
        )
        assert "Nội dung tiếng Việt UTF-8" in txt_doc[0].get_text()
        txt_doc.close()

        # 7. Kiểm tra lịch sử xử lý (History) đã lưu thực tế
        hist_res = client.get("/api/v1/history", headers=headers)
        assert hist_res.status_code == 200
        assert len(hist_res.json()["data"]) >= 5
    finally:
        app.dependency_overrides.pop(get_storage, None)


def test_pdf_rejects_corrupt_and_empty_inputs(client: TestClient) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        empty_res = client.post(
            "/api/v1/pdf/process",
            data={"tool_slug": "compress-medium", "options_json": "{}"},
            files=[("files", ("rong.pdf", b"", "application/pdf"))],
        )
        assert empty_res.status_code == 400
        assert empty_res.json()["error"]["code"] == "EMPTY_FILE"

        fake_res = client.post(
            "/api/v1/pdf/process",
            data={"tool_slug": "compress-medium", "options_json": "{}"},
            files=[("files", ("gia.pdf", b"not-a-real-pdf-header", "application/pdf"))],
        )
        assert fake_res.status_code == 400
        assert fake_res.json()["error"]["code"] == "INVALID_PDF_SIGNATURE"
    finally:
        app.dependency_overrides.pop(get_storage, None)
