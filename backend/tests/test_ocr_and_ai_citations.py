from __future__ import annotations

import io
import shutil

import pymupdf
import pytest
from docx import Document
from fastapi.testclient import TestClient
from PIL import Image

from app.api.v1.pdf import get_storage
from app.engines.ocr_engine import OcrEngine
from app.main import app
from app.schemas.ai import CitationItem, GeminiPdfAnalysisResponse
from app.services.ai.ai_pdf_service import AIPdfService
from app.services.storage_service import InMemoryStorageBackend


def _create_scanned_vietnamese_pdf(page_texts: list[str]) -> bytes:
    """Tạo PDF scan thực sự (chỉ chứa ảnh raster, không có text layer) với tiếng Việt có dấu."""
    raster_pdf = pymupdf.open()
    try:
        for text in page_texts:
            tmp = pymupdf.open()
            try:
                p = tmp.new_page(width=800, height=500)
                p.insert_htmlbox(
                    pymupdf.Rect(50, 80, 750, 420),
                    (
                        "<div style='font-family:sans-serif;font-size:28px;font-weight:bold;color:#111;'>"
                        f"{text}</div>"
                    ),
                )
                pix = p.get_pixmap(dpi=200)
                img_bytes = pix.tobytes("png")
            finally:
                tmp.close()

            scan_page = raster_pdf.new_page(width=800, height=500)
            scan_page.insert_image(scan_page.rect, stream=img_bytes)
        return raster_pdf.tobytes()
    finally:
        raster_pdf.close()


def _create_vietnamese_png(text: str) -> bytes:
    tmp = pymupdf.open()
    try:
        p = tmp.new_page(width=800, height=300)
        p.insert_htmlbox(
            pymupdf.Rect(40, 60, 760, 240),
            f"<div style='font-family:sans-serif;font-size:28px;color:#000;'>{text}</div>",
        )
        return p.get_pixmap(dpi=200).tobytes("png")
    finally:
        tmp.close()


def test_ai_sanitize_citations_filters_out_of_range_and_insufficient() -> None:
    analysis = GeminiPdfAnalysisResponse(
        answer_markdown="Trích dẫn từ trang 2.",
        has_sufficient_info=True,
        detected_language="vi",
        citations=[
            CitationItem(page_number=2, quote_excerpt="Hợp đồng", relevance_score=0.9),
            CitationItem(page_number=99, quote_excerpt="Sai trang", relevance_score=0.5),
        ],
    )
    AIPdfService._sanitize_citations(analysis, max_pages=3)
    assert [c.page_number for c in analysis.citations] == [2]

    analysis_missing = GeminiPdfAnalysisResponse(
        answer_markdown="Tài liệu không đề cập thông tin này.",
        has_sufficient_info=False,
        detected_language="vi",
        citations=[CitationItem(page_number=1, quote_excerpt="Không liên quan", relevance_score=0.1)],
    )
    AIPdfService._sanitize_citations(analysis_missing, max_pages=3)
    assert analysis_missing.citations == []


def test_ocr_preprocessing_runs_with_opencv() -> None:
    png_bytes = _create_vietnamese_png("Cộng hòa Xã hội Chủ nghĩa Việt Nam")
    with Image.open(io.BytesIO(png_bytes)) as im:
        pre = OcrEngine.preprocess_image(im, denoise=True)
        assert pre.width > 0 and pre.height > 0


@pytest.mark.skipif(
    shutil.which("tesseract") is None,
    reason="Máy host chưa cài nhị phân tesseract (được kiểm thử thực tế trong container Docker)",
)
def test_real_vietnamese_ocr_pdf_image_word_and_searchable_pdf(client: TestClient) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "ocrtest@pdfviet.vn",
                "password": "TestPassword@2026",
                "full_name": "OCR Tester",
            },
        )
        headers = {"Authorization": f"Bearer {reg.json()['data']['access_token']}"}

        scanned_pdf = _create_scanned_vietnamese_pdf(
            [
                "Hợp đồng lao động số một — Nơi nhận: GIÁM ĐỐC",
                "Điều khoản bảo mật thông tin",
            ]
        )
        # Xác nhận PDF đầu vào thực sự là PDF scan (không có text layer)
        src_doc = pymupdf.open(stream=scanned_pdf, filetype="pdf")
        assert src_doc.page_count == 2
        assert src_doc[0].get_text().strip() == ""
        src_doc.close()

        # 1. OCR PDF scan (vie) -> kiểm tra dấu tiếng Việt & chữ in hoa có dấu (GIÁM ĐỐC, Nơi nhận)
        ocr_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "ocr-scanned-pdf", "options_json": '{"dpi": 250, "lang": "vie"}'},
            files=[("files", ("scan.pdf", scanned_pdf, "application/pdf"))],
        )
        assert ocr_res.status_code == 200, ocr_res.text
        ocr_raw = client.get(ocr_res.json()["data"]["download_url"]).content
        assert ocr_raw.startswith(b"\xef\xbb\xbf")
        ocr_text = ocr_raw.decode("utf-8-sig")
        assert "=== Trang 1 ===" in ocr_text
        assert "=== Trang 2 ===" in ocr_text
        assert "Hợp đồng" in ocr_text
        assert "Nơi nhận" in ocr_text
        assert "GIÁM ĐỐC" in ocr_text
        assert "bảo mật" in ocr_text

        # 2. OCR ảnh thực tế
        png_bytes = _create_vietnamese_png("Cộng hòa Xã hội Chủ nghĩa Việt Nam — Quyền và nghĩa vụ")
        img_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "ocr-image", "options_json": '{"dpi": 250, "lang": "vie+eng"}'},
            files=[("files", ("anh_vi.png", png_bytes, "image/png"))],
        )
        assert img_res.status_code == 200, img_res.text
        img_text = " ".join(
            client.get(img_res.json()["data"]["download_url"])
            .content.decode("utf-8-sig")
            .split()
        )
        assert "Việt Nam" in img_text
        assert "Quyền và nghĩa vụ" in img_text

        # 3. OCR sang Word (.docx) -> mở bằng python-docx và kiểm tra nội dung + số trang
        docx_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "ocr-to-word", "options_json": '{"dpi": 200, "lang": "vie+eng"}'},
            files=[("files", ("scan.pdf", scanned_pdf, "application/pdf"))],
        )
        assert docx_res.status_code == 200, docx_res.text
        docx_bytes = client.get(docx_res.json()["data"]["download_url"]).content
        word_doc = Document(io.BytesIO(docx_bytes))
        joined = "\n".join(p.text for p in word_doc.paragraphs)
        assert "Trang 1" in joined
        assert "Trang 2" in joined
        assert "Hợp đồng" in joined or "bảo mật" in joined

        # 4. Tạo PDF có thể tìm kiếm (ocr-searchable-pdf) -> kiểm tra search_for()
        spdf_res = client.post(
            "/api/v1/pdf/process",
            headers=headers,
            data={"tool_slug": "ocr-searchable-pdf", "options_json": '{"dpi": 200, "lang": "vie+eng"}'},
            files=[("files", ("scan.pdf", scanned_pdf, "application/pdf"))],
        )
        assert spdf_res.status_code == 200, spdf_res.text
        spdf_bytes = client.get(spdf_res.json()["data"]["download_url"]).content
        s_doc = pymupdf.open(stream=spdf_bytes, filetype="pdf")
        assert s_doc.page_count == 2
        assert len(s_doc[0].search_for("đồng")) > 0 or len(s_doc[0].get_text().strip()) > 0
        assert len(s_doc[1].search_for("bảo mật")) > 0 or len(s_doc[1].get_text().strip()) > 0
        s_doc.close()
    finally:
        app.dependency_overrides.pop(get_storage, None)
