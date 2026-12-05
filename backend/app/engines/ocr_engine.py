from __future__ import annotations

import io
import shutil
from dataclasses import dataclass, field
from typing import Any

import cv2
import numpy as np
import pymupdf
import pytesseract
from docx import Document
from docx.oxml.ns import qn
from fastapi import status
from PIL import Image, UnidentifiedImageError

from app.core.exceptions import AppException


@dataclass
class OcrProcessedOutput:
    data: bytes
    filename: str
    mime_type: str
    extension: str
    input_page_count: int | None
    output_page_count: int | None
    details: dict[str, Any] = field(default_factory=dict)


def _base_stem(filename: str) -> str:
    clean = filename.replace("\\", "/").split("/")[-1]
    if "." in clean:
        return clean.rsplit(".", 1)[0]
    return clean or "tai-lieu"


class OcrEngine:
    """Engine OCR tiếng Việt có dấu sử dụng Tesseract (vie+eng), OpenCV, PyMuPDF và python-docx."""

    def ensure_tesseract_ready(self, lang: str = "vie+eng") -> None:
        if shutil.which("tesseract") is None and not getattr(
            pytesseract.pytesseract, "tesseract_cmd", None
        ):
            raise AppException(
                message="Máy chủ chưa cài đặt Tesseract OCR.",
                code="TESSERACT_NOT_INSTALLED",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        try:
            available = set(pytesseract.get_languages(config=""))
        except Exception as exc:
            raise AppException(
                message="Không thể khởi chạy Tesseract OCR trên máy chủ.",
                code="TESSERACT_UNAVAILABLE",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from exc

        for required in [part.strip() for part in lang.split("+") if part.strip()]:
            if required not in available:
                raise AppException(
                    message=f"Thiếu gói ngôn ngữ Tesseract '{required}' (cần vie+eng để nhận diện tiếng Việt).",
                    code="TESSERACT_LANG_MISSING",
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

    @staticmethod
    def preprocess_image(pil_img: Image.Image, denoise: bool = True) -> Image.Image:
        """Tiền xử lý ảnh bảo toàn dấu tiếng Việt và tự động làm mờ con dấu đỏ bằng kênh Red."""
        arr = np.array(pil_img.convert("RGB"))
        # Kênh Đỏ giữ chữ đen/xanh sắc nét nhưng làm mờ con dấu đỏ hành chính chồng lên chữ
        gray = arr[:, :, 0]

        # Tăng độ phân giải cho ảnh nhỏ để Tesseract LSTM giữ nguyên các dấu nhỏ (., ?, ~, ă, ơ, ư)
        h, w = gray.shape[:2]
        if max(h, w) < 2200:
            scale = min(2.0, 2200 / max(h, w))
            gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

        if denoise:
            # Cân bằng tương phản cục bộ nhẹ (CLAHE), tránh medianBlur/Otsu làm mất dấu tiếng Việt
            clahe = cv2.createCLAHE(clipLimit=1.5, tileGridSize=(8, 8))
            gray = clahe.apply(gray)

        return Image.fromarray(gray)

    @staticmethod
    def _load_pages_as_images(
        filename: str,
        raw_bytes: bytes,
        dpi: int,
    ) -> list[Image.Image]:
        if raw_bytes.lstrip().startswith(b"%PDF-"):
            try:
                doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
            except Exception as exc:
                raise AppException(
                    message=f"Không thể đọc tệp PDF '{filename}'.",
                    code="CORRUPTED_PDF",
                    status_code=status.HTTP_400_BAD_REQUEST,
                ) from exc
            try:
                if doc.needs_pass:
                    raise AppException(
                        message="Tệp PDF đang khóa mật khẩu. Vui lòng mở khóa trước khi chạy OCR.",
                        code="PDF_ENCRYPTED",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                if doc.page_count <= 0:
                    raise AppException(
                        message="Tệp PDF không có trang nào.",
                        code="PDF_NO_PAGES",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                images: list[Image.Image] = []
                for page in doc:
                    pix = page.get_pixmap(dpi=dpi)
                    mode = "RGB" if pix.n < 4 else "RGBA"
                    img = Image.frombytes(mode, (pix.width, pix.height), pix.samples).convert("RGB")
                    images.append(img)
                return images
            finally:
                doc.close()

        # Ảnh đơn lẻ (JPG/PNG/WEBP...)
        try:
            img = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
            return [img]
        except (UnidentifiedImageError, Exception) as exc:
            raise AppException(
                message=f"Tệp '{filename}' không phải tệp PDF hoặc hình ảnh hợp lệ.",
                code="INVALID_OCR_INPUT",
                status_code=status.HTTP_400_BAD_REQUEST,
            ) from exc

    def process(
        self,
        tool_slug: str,
        files: list[tuple[str, bytes]],
        options: dict[str, Any],
    ) -> OcrProcessedOutput:
        if not files:
            raise AppException(
                message="Vui lòng tải lên tệp PDF scan hoặc hình ảnh.",
                code="NO_FILES_PROVIDED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        fname, raw_bytes = files[0]
        if not raw_bytes:
            raise AppException(
                message="Tệp tải lên bị rỗng.",
                code="EMPTY_FILE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        dpi = max(120, min(350, int(options.get("dpi", 250))))
        lang = str(options.get("lang", "vie")).strip() or "vie"
        denoise = bool(options.get("denoise", True))
        tesseract_cfg = "--oem 1 --psm 6"

        if tool_slug == "ocr-image" and raw_bytes.lstrip().startswith(b"%PDF-"):
            raise AppException(
                message="Công cụ OCR ảnh chỉ nhận tệp hình ảnh (JPG/PNG). Với PDF scan vui lòng dùng 'OCR PDF scan'.",
                code="EXPECTED_IMAGE_FOR_OCR_IMAGE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        pages_imgs = self._load_pages_as_images(fname, raw_bytes, dpi=dpi)
        self.ensure_tesseract_ready(lang=lang)
        stem = _base_stem(fname)

        try:
            if tool_slug == "ocr-searchable-pdf":
                merged = pymupdf.open()
                recognized_pages: list[dict[str, Any]] = []
                try:
                    for idx, img in enumerate(pages_imgs, start=1):
                        pre = self.preprocess_image(img, denoise=denoise)
                        pdf_page_bytes = pytesseract.image_to_pdf_or_hocr(
                            pre, extension="pdf", lang=lang, config=tesseract_cfg
                        )
                        page_doc = pymupdf.open(stream=pdf_page_bytes, filetype="pdf")
                        try:
                            text_found = (page_doc[0].get_text() or "").strip()
                            recognized_pages.append(
                                {"page": idx, "char_count": len(text_found)}
                            )
                            merged.insert_pdf(page_doc)
                        finally:
                            page_doc.close()
                    out_bytes = merged.tobytes(deflate=True, garbage=3)
                finally:
                    merged.close()

                # Kiểm chứng lại PDF đầu ra đọc được và có số trang khớp
                verify_doc = pymupdf.open(stream=out_bytes, filetype="pdf")
                try:
                    out_pages = verify_doc.page_count
                    if out_pages != len(pages_imgs):
                        raise AppException(
                            message="Số trang PDF đầu ra không khớp với tài liệu gốc.",
                            code="OCR_PAGE_MISMATCH",
                            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                        )
                finally:
                    verify_doc.close()

                return OcrProcessedOutput(
                    data=out_bytes,
                    filename=f"{stem}_ocr_searchable.pdf",
                    mime_type="application/pdf",
                    extension="pdf",
                    input_page_count=len(pages_imgs),
                    output_page_count=out_pages,
                    details={"lang": lang, "dpi": dpi, "pages": recognized_pages},
                )

            # Trích xuất văn bản tiếng Việt từng trang cho ocr-scanned-pdf / ocr-image / ocr-to-word
            page_texts: list[tuple[int, str]] = []
            for idx, img in enumerate(pages_imgs, start=1):
                pre = self.preprocess_image(img, denoise=denoise)
                txt = (
                    pytesseract.image_to_string(pre, lang=lang, config=tesseract_cfg) or ""
                ).strip()
                page_texts.append((idx, txt))

            if tool_slug == "ocr-to-word":
                word_doc = Document()
                normal_style = word_doc.styles["Normal"]
                normal_style.font.name = "Times New Roman"
                rpr = normal_style.element.get_or_add_rPr()
                rfonts = rpr.get_or_add_rFonts()
                rfonts.set(qn("w:ascii"), "Times New Roman")
                rfonts.set(qn("w:hAnsi"), "Times New Roman")
                rfonts.set(qn("w:cs"), "Times New Roman")

                for idx, txt in page_texts:
                    heading = word_doc.add_heading(f"Trang {idx}", level=2)
                    for run in heading.runs:
                        run.font.name = "Arial"
                    if txt:
                        for para in txt.splitlines():
                            if para.strip():
                                p = word_doc.add_paragraph(para.strip())
                                for run in p.runs:
                                    run.font.name = "Times New Roman"
                    else:
                        word_doc.add_paragraph("(Không nhận dạng được văn bản trên trang này)")
                    if idx < len(page_texts):
                        word_doc.add_page_break()

                buf = io.BytesIO()
                word_doc.save(buf)
                out_bytes = buf.getvalue()

                # Kiểm chứng tệp DOCX mở lại được bằng python-docx
                check_doc = Document(io.BytesIO(out_bytes))
                if len(check_doc.paragraphs) == 0:
                    raise AppException(
                        message="Tệp Word đầu ra không chứa nội dung hợp lệ.",
                        code="OCR_EMPTY_DOCX",
                        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    )

                return OcrProcessedOutput(
                    data=out_bytes,
                    filename=f"{stem}_ocr.docx",
                    mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    extension="docx",
                    input_page_count=len(pages_imgs),
                    output_page_count=len(pages_imgs),
                    details={
                        "lang": lang,
                        "dpi": dpi,
                        "pages": [{"page": p, "char_count": len(t)} for p, t in page_texts],
                    },
                )

            # ocr-scanned-pdf và ocr-image -> xuất văn bản UTF-8 kèm BOM để Windows/Excel/Notepad hiển thị chuẩn tiếng Việt
            blocks = [f"=== Trang {idx} ===\n{txt}" for idx, txt in page_texts]
            full_text = "\n\n".join(blocks).encode("utf-8-sig")
            return OcrProcessedOutput(
                data=full_text,
                filename=f"{stem}_ocr.txt",
                mime_type="text/plain; charset=utf-8",
                extension="txt",
                input_page_count=len(pages_imgs),
                output_page_count=len(pages_imgs),
                details={
                    "lang": lang,
                    "dpi": dpi,
                    "pages": [{"page": p, "text": t} for p, t in page_texts],
                },
            )
        finally:
            for im in pages_imgs:
                im.close()
