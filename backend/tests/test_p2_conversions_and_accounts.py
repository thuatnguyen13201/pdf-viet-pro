from __future__ import annotations

import io
import os
import shutil
import zipfile
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch

import docx
import openpyxl
import pymupdf
import pytest
from ebooklib import epub
from fastapi.testclient import TestClient
from pptx import Presentation

from app.api.v1.pdf import get_storage
from app.core.exceptions import AppException
from app.engines.conversion_engine import ConversionEngine, validate_safe_public_url
from app.main import app
from app.services.storage_service import InMemoryStorageBackend


def _make_rich_vietnamese_pdf() -> bytes:
    """Tạo file PDF tiếng Việt có dấu + bảng biểu thực tế để kiểm thử chuyển đổi."""
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    page.insert_htmlbox(
        pymupdf.Rect(40, 40, 555, 420),
        (
            "<div style='font-family:sans-serif;font-size:13px;'>"
            "<h2>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</h2>"
            "<p>Báo cáo tổng kết hoạt động kinh doanh năm 2026 của PDF VIỆT PRO.</p>"
            "<table border='1' cellspacing='0' cellpadding='4'>"
            "<tr><th>Hạng mục</th><th>Số lượng</th><th>Ghi chú</th></tr>"
            "<tr><td>Hợp đồng số</td><td>120</td><td>Đã ký</td></tr>"
            "<tr><td>Tài liệu OCR</td><td>450</td><td>Tiếng Việt</td></tr>"
            "</table>"
            "</div>"
        ),
    )
    buf = io.BytesIO()
    doc.save(buf)
    doc.close()
    return buf.getvalue()


def _make_sample_docx_bytes() -> bytes:
    d = docx.Document()
    d.add_heading("Tài liệu Word Tiếng Việt Có Dấu", level=1)
    d.add_paragraph("Nội dung thử nghiệm chuyển đổi Word sang PDF: đ, ă, â, ê, ô, ơ, ư.")
    tbl = d.add_table(rows=2, cols=2)
    tbl.cell(0, 0).text = "Cột A"
    tbl.cell(0, 1).text = "Cột B"
    tbl.cell(1, 0).text = "Giá trị 1"
    tbl.cell(1, 1).text = "Giá trị 2"
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def _make_sample_xlsx_bytes() -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "BaoCao"
    ws.append(["Mã", "Tên sản phẩm", "Số lượng"])
    ws.append(["SP01", "Máy in tài liệu", 12])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _make_sample_pptx_bytes() -> bytes:
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "Bài thuyết trình tiếng Việt"
    slide.placeholders[1].text = "Kiểm thử chuyển PowerPoint sang PDF"
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def test_ssrf_protection_blocks_private_and_metadata_urls() -> None:
    blocked = [
        "file:///etc/passwd",
        "http://127.0.0.1:8000/api/v1/health",
        "http://localhost/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.15:8080/internal",
        "http://192.168.1.1/",
        "http://postgres:5432/",
        "http://redis:6379/",
    ]
    for url in blocked:
        with pytest.raises(AppException) as exc:
            validate_safe_public_url(url)
        assert exc.value.status_code == 400


def test_pdf_conversions_to_word_excel_pptx_and_epub_verify_outputs(
    client: TestClient,
) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        guest_token = client.post("/api/v1/auth/guest").json()["data"]["session_token"]
        headers = {"X-Guest-Token": guest_token}
        rich_pdf = _make_rich_vietnamese_pdf()

        # 1. PDF -> Word
        w_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "pdf-to-word", "options_json": "{}"},
            files=[("files", ("bao_cao.pdf", rich_pdf, "application/pdf"))],
        )
        assert w_res.status_code == 200
        dl_w = client.get(w_res.json()["data"]["download_url"])
        assert dl_w.status_code == 200
        parsed_docx = docx.Document(io.BytesIO(dl_w.content))
        full_docx_text = "\n".join(p.text for p in parsed_docx.paragraphs)
        for tbl in parsed_docx.tables:
            for row in tbl.rows:
                full_docx_text += "\n" + " ".join(c.text for c in row.cells)
        assert "PDF" in full_docx_text

        # 2. PDF -> Excel
        x_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "pdf-to-excel", "options_json": "{}"},
            files=[("files", ("bang_so_lieu.pdf", rich_pdf, "application/pdf"))],
        )
        assert x_res.status_code == 200
        dl_x = client.get(x_res.json()["data"]["download_url"])
        assert dl_x.status_code == 200
        wb = openpyxl.load_workbook(io.BytesIO(dl_x.content))
        assert len(wb.sheetnames) >= 1
        ws = wb[wb.sheetnames[0]]
        assert ws.max_row >= 1
        wb.close()

        # 3. PDF -> PowerPoint (image mode & text mode)
        for mode in ("image", "text"):
            p_res = client.post(
                "/api/v1/pdf/process",
                headers=headers,
                data={"tool_slug": "pdf-to-powerpoint", "options_json": f'{{"mode":"{mode}"}}'},
                files=[("files", ("slide.pdf", rich_pdf, "application/pdf"))],
            )
            assert p_res.status_code == 200
            assert p_res.json()["data"]["details"]["conversion_mode"] == mode
            dl_p = client.get(p_res.json()["data"]["download_url"])
            prs = Presentation(io.BytesIO(dl_p.content))
            assert len(prs.slides) == 1

        # 4. PDF -> EPUB
        e_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "pdf-to-epub", "options_json": "{}"},
            files=[("files", ("sach.pdf", rich_pdf, "application/pdf"))],
        )
        assert e_res.status_code == 200
        dl_e = client.get(e_res.json()["data"]["download_url"])
        with zipfile.ZipFile(io.BytesIO(dl_e.content), "r") as zf:
            assert any(name.endswith(".xhtml") for name in zf.namelist())
    finally:
        app.dependency_overrides.pop(get_storage, None)


@pytest.mark.skipif(
    not (shutil.which("soffice") or shutil.which("libreoffice")),
    reason="LibreOffice chỉ chạy trong Linux container / môi trường đã cài LibreOffice.",
)
def test_libreoffice_office_to_pdf_tools_end_to_end(client: TestClient) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        samples = [
            ("word-to-pdf", "mau.docx", _make_sample_docx_bytes(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
            ("excel-to-pdf", "mau.xlsx", _make_sample_xlsx_bytes(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            ("powerpoint-to-pdf", "mau.pptx", _make_sample_pptx_bytes(), "application/vnd.openxmlformats-officedocument.presentationml.presentation"),
        ]
        for slug, fname, content, mime in samples:
            res = client.post(
                "/api/v1/pdf/process",
                data={"tool_slug": slug, "options_json": "{}"},
                files=[("files", (fname, content, mime))],
            )
            assert res.status_code == 200, res.text
            dl = client.get(res.json()["data"]["download_url"])
            doc = pymupdf.open(stream=dl.content, filetype="pdf")
            assert doc.page_count >= 1
            doc.close()
    finally:
        app.dependency_overrides.pop(get_storage, None)


@pytest.mark.skipif(
    not shutil.which("gs"),
    reason="Ghostscript chỉ chạy trong Linux container / môi trường đã cài gs.",
)
def test_pdf_to_pdfa_ghostscript(client: TestClient) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        res = client.post(
            "/api/v1/pdf/process",
            data={"tool_slug": "pdf-to-pdfa", "options_json": "{}"},
            files=[("files", ("doc.pdf", _make_rich_vietnamese_pdf(), "application/pdf"))],
        )
        assert res.status_code == 200, res.text
        details = res.json()["data"]["details"]
        assert details["engine"] == "ghostscript_pdfa2"
        dl = client.get(res.json()["data"]["download_url"])
        doc = pymupdf.open(stream=dl.content, filetype="pdf")
        assert doc.page_count == 1
        doc.close()
    finally:
        app.dependency_overrides.pop(get_storage, None)


@pytest.mark.skipif(
    not os.path.exists("/ms-playwright"),
    reason="Playwright Chromium chạy trong Docker image (/ms-playwright).",
)
def test_html_and_epub_to_pdf_playwright(client: TestClient) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        html_bytes = "<html><body><h1>Xin chào PDF VIỆT PRO</h1><p>Tiếng Việt có dấu ă â đ ê ô ơ ư.</p></body></html>".encode("utf-8")
        h_res = client.post(
            "/api/v1/pdf/process",
            data={"tool_slug": "html-to-pdf", "options_json": "{}"},
            files=[("files", ("trang.html", html_bytes, "text/html"))],
        )
        assert h_res.status_code == 200, h_res.text
        dl_h = client.get(h_res.json()["data"]["download_url"])
        doc_h = pymupdf.open(stream=dl_h.content, filetype="pdf")
        assert doc_h.page_count >= 1
        assert "PDF VIỆT PRO" in doc_h[0].get_text()
        doc_h.close()

        # Tạo EPUB bằng pdf-to-epub rồi chuyển lại EPUB -> PDF
        epub_res = client.post(
            "/api/v1/pdf/process",
            data={"tool_slug": "pdf-to-epub", "options_json": "{}"},
            files=[("files", ("src.pdf", _make_rich_vietnamese_pdf(), "application/pdf"))],
        )
        epub_bytes = client.get(epub_res.json()["data"]["download_url"]).content

        e2p_res = client.post(
            "/api/v1/pdf/process",
            data={"tool_slug": "epub-to-pdf", "options_json": "{}"},
            files=[("files", ("sach.epub", epub_bytes, "application/epub+zip"))],
        )
        assert e2p_res.status_code == 200, e2p_res.text
        dl_e2p = client.get(e2p_res.json()["data"]["download_url"])
        doc_e2p = pymupdf.open(stream=dl_e2p.content, filetype="pdf")
        assert doc_e2p.page_count >= 1
        doc_e2p.close()
    finally:
        app.dependency_overrides.pop(get_storage, None)


def test_account_forgot_reset_verify_email_profile_and_change_password(
    client: TestClient,
) -> None:
    captured_emails: list[tuple[str, str]] = []

    def _capture_verify(self, to_email: str, verify_url: str) -> bool:
        captured_emails.append(("verify", verify_url))
        return True

    def _capture_reset(self, to_email: str, reset_url: str) -> bool:
        captured_emails.append(("reset", reset_url))
        return True

    with (
        patch("app.services.email_service.EmailService.send_verification_email", _capture_verify),
        patch("app.services.email_service.EmailService.send_password_reset_email", _capture_reset),
    ):
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "account@pdfviet.vn",
                "password": "OldPassword@2026",
                "full_name": "Nguyen Account",
            },
        )
        assert reg.status_code == 201
        old_token = reg.json()["data"]["access_token"]
        headers = {"Authorization": f"Bearer {old_token}"}

        # 1. Xác minh email qua token trong email gửi ra
        verify_url = [u for kind, u in captured_emails if kind == "verify"][0]
        verify_token = parse_qs(urlparse(verify_url).query)["token"][0]
        v_res = client.post(
            "/api/v1/auth/verify-email",
            headers=headers,
            json={"token": verify_token},
        )
        assert v_res.status_code == 200
        assert v_res.json()["data"]["is_verified"] is True

        # Token dùng lại lần 2 bị từ chối
        assert client.post("/api/v1/auth/verify-email", headers=headers, json={"token": verify_token}).status_code == 400

        # 2. Xem & cập nhật hồ sơ
        prof = client.get("/api/v1/users/me", headers=headers)
        assert prof.status_code == 200
        assert prof.json()["data"]["email"] == "account@pdfviet.vn"

        upd = client.patch(
            "/api/v1/users/me",
            headers=headers,
            json={"full_name": "Nguyễn Hồ Sơ Mới"},
        )
        assert upd.status_code == 200
        assert upd.json()["data"]["full_name"] == "Nguyễn Hồ Sơ Mới"

        # 3. Quên mật khẩu (không tiết lộ email tồn tại hay không)
        fp_unknown = client.post("/api/v1/auth/forgot-password", json={"email": "khongtontai@pdfviet.vn"})
        fp_known = client.post("/api/v1/auth/forgot-password", json={"email": "account@pdfviet.vn"})
        assert fp_unknown.status_code == 200
        assert fp_known.status_code == 200
        assert fp_unknown.json()["message"] == fp_known.json()["message"]

        reset_url = [u for kind, u in captured_emails if kind == "reset"][0]
        reset_token = parse_qs(urlparse(reset_url).query)["token"][0]
        rp_res = client.post(
            "/api/v1/auth/reset-password",
            json={"token": reset_token, "new_password": "NewPassword@2026"},
        )
        assert rp_res.status_code == 200

        # Token JWT cũ phải bị thu hồi do token_version tăng
        assert client.get("/api/v1/users/me", headers=headers).status_code == 401

        # Đăng nhập mật khẩu mới -> đổi mật khẩu từ trang hồ sơ
        login_res = client.post(
            "/api/v1/auth/login",
            json={"email": "account@pdfviet.vn", "password": "NewPassword@2026"},
        )
        assert login_res.status_code == 200
        new_headers = {"Authorization": f"Bearer {login_res.json()['data']['access_token']}"}
        cp_res = client.post(
            "/api/v1/users/me/change-password",
            headers=new_headers,
            json={
                "current_password": "NewPassword@2026",
                "new_password": "FinalPassword@2026",
            },
        )
        assert cp_res.status_code == 200
        assert client.get("/api/v1/users/me", headers=new_headers).status_code == 401
