from __future__ import annotations

import base64
import html
import io
import ipaddress
import os
import re
import shutil
import socket
import subprocess
import tempfile
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import docx
import openpyxl
import pymupdf
from ebooklib import ITEM_DOCUMENT, ITEM_IMAGE, ITEM_STYLE, epub
from fastapi import status
from pptx import Presentation
from pptx.util import Inches, Pt

from app.core.exceptions import AppException
from app.engines.ocr_engine import OcrEngine


@dataclass
class ConversionOutput:
    data: bytes
    filename: str
    mime_type: str
    extension: str
    input_page_count: int | None
    output_page_count: int | None
    details: dict[str, Any] = field(default_factory=dict)


_BLOCKED_INTERNAL_HOSTS = {
    "localhost",
    "localhost.localdomain",
    "metadata.google.internal",
    "metadata",
    "postgres",
    "redis",
    "minio",
    "clamav",
    "backend",
    "worker",
    "celery-beat",
    "frontend",
    "nginx",
}


def _base_stem(filename: str) -> str:
    clean = filename.replace("\\", "/").split("/")[-1]
    if "." in clean:
        return clean.rsplit(".", 1)[0]
    return clean or "tai-lieu"


def _verify_pdf(raw_bytes: bytes, label: str = "PDF đầu ra") -> int:
    if not raw_bytes:
        raise AppException(
            message=f"{label} bị rỗng.",
            code="EMPTY_OUTPUT_PDF",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
    try:
        doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
    except Exception as exc:
        raise AppException(
            message=f"{label} không hợp lệ hoặc không thể mở.",
            code="INVALID_OUTPUT_PDF",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        ) from exc
    try:
        if doc.page_count <= 0:
            raise AppException(
                message=f"{label} không có trang nào.",
                code="EMPTY_OUTPUT_PAGES",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return doc.page_count
    finally:
        doc.close()


def _open_input_pdf(raw_bytes: bytes, filename: str) -> pymupdf.Document:
    try:
        doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
    except Exception as exc:
        raise AppException(
            message=f"Không thể đọc tệp PDF '{filename}'. Tệp có thể bị hỏng.",
            code="CORRUPTED_PDF",
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc
    if doc.needs_pass:
        doc.close()
        raise AppException(
            message="Tệp PDF đang khóa mật khẩu. Vui lòng mở khóa trước khi chuyển đổi.",
            code="PDF_ENCRYPTED",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    if doc.page_count <= 0:
        doc.close()
        raise AppException(
            message="Tệp PDF không có trang nào.",
            code="PDF_NO_PAGES",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    return doc


def _is_forbidden_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return True
    if (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    ):
        return True
    # Chặn CGNAT 100.64.0.0/10 và cloud metadata IPv4
    if isinstance(ip, ipaddress.IPv4Address) and ip in ipaddress.ip_network("100.64.0.0/10"):
        return True
    return False


def validate_safe_public_url(url: str) -> str:
    """Chặn SSRF: chỉ cho phép HTTP/HTTPS công cộng, chặn mọi IP nội bộ / metadata / localhost."""
    parsed = urlparse((url or "").strip())
    scheme = parsed.scheme.lower()
    if scheme not in {"http", "https"}:
        raise AppException(
            message="Chỉ hỗ trợ URL giao thức http:// hoặc https:// công cộng.",
            code="SSRF_UNSUPPORTED_SCHEME",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    hostname = (parsed.hostname or "").strip().lower()
    if (
        not hostname
        or hostname in _BLOCKED_INTERNAL_HOSTS
        or hostname.endswith((".local", ".internal", ".localhost", ".arpa"))
    ):
        raise AppException(
            message="Địa chỉ nội bộ hoặc tên miền hệ thống bị chặn vì lý do bảo mật (SSRF).",
            code="SSRF_BLOCKED_HOST",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    # Nếu hostname là IP literal -> kiểm tra ngay
    try:
        ipaddress.ip_address(hostname)
        if _is_forbidden_ip(hostname):
            raise AppException(
                message="Không được phép truy cập địa chỉ IP nội bộ hoặc riêng tư (SSRF).",
                code="SSRF_BLOCKED_IP",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return url.strip()
    except ValueError:
        pass

    # Phân giải DNS và kiểm tra tất cả bản ghi trả về
    try:
        infos = socket.getaddrinfo(hostname, parsed.port or (443 if scheme == "https" else 80))
    except socket.gaierror as exc:
        raise AppException(
            message=f"Không thể phân giải tên miền '{hostname}'.",
            code="HTML_URL_DNS_ERROR",
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc

    if not infos:
        raise AppException(
            message=f"Tên miền '{hostname}' không có bản ghi địa chỉ hợp lệ.",
            code="HTML_URL_DNS_ERROR",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    for _, _, _, _, sockaddr in infos:
        resolved_ip = sockaddr[0]
        if _is_forbidden_ip(resolved_ip):
            raise AppException(
                message="Tên miền phân giải về địa chỉ mạng nội bộ/riêng tư và đã bị chặn (SSRF).",
                code="SSRF_BLOCKED_IP",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

    return url.strip()


class ConversionEngine:
    """Engine chuyển đổi thực tế cho 10 công cụ Office, HTML, PDF/A và EPUB."""

    def process(
        self,
        tool_slug: str,
        files: list[tuple[str, bytes]],
        options: dict[str, Any],
    ) -> ConversionOutput:
        handlers = {
            "word-to-pdf": lambda fls, opt: self._office_to_pdf(fls, kind="word"),
            "excel-to-pdf": lambda fls, opt: self._office_to_pdf(fls, kind="excel"),
            "powerpoint-to-pdf": lambda fls, opt: self._office_to_pdf(fls, kind="powerpoint"),
            "pdf-to-word": self._pdf_to_word,
            "pdf-to-excel": self._pdf_to_excel,
            "pdf-to-powerpoint": self._pdf_to_powerpoint,
            "html-to-pdf": self._html_to_pdf,
            "pdf-to-pdfa": self._pdf_to_pdfa,
            "pdf-to-epub": self._pdf_to_epub,
            "epub-to-pdf": self._epub_to_pdf,
        }
        handler = handlers.get(tool_slug)
        if handler is None:
            raise AppException(
                message=f"Công cụ '{tool_slug}' không nằm trong danh sách chuyển đổi.",
                code="TOOL_NOT_IMPLEMENTED",
                status_code=status.HTTP_501_NOT_IMPLEMENTED,
            )
        return handler(files, options)

    def _find_libreoffice(self) -> str:
        for candidate in ("soffice", "libreoffice"):
            found = shutil.which(candidate)
            if found:
                return found
        if os.name == "nt":
            win_path = r"C:\Program Files\LibreOffice\program\soffice.exe"
            if os.path.exists(win_path):
                return win_path
        raise AppException(
            message="Máy chủ chưa sẵn sàng LibreOffice để chuyển đổi tài liệu Office.",
            code="LIBREOFFICE_UNAVAILABLE",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    def _office_to_pdf(self, files: list[tuple[str, bytes]], kind: str) -> ConversionOutput:
        fname, raw = files[0]
        ext = fname.rsplit(".", 1)[-1].lower() if "." in fname else ""
        allowed = {
            "word": {"doc", "docx", "odt", "rtf"},
            "excel": {"xls", "xlsx", "ods", "csv"},
            "powerpoint": {"ppt", "pptx", "odp"},
        }[kind]
        if ext not in allowed:
            raise AppException(
                message=f"Định dạng '.{ext}' không phù hợp. Hãy tải tệp thuộc nhóm: {', '.join(sorted(allowed))}.",
                code="INVALID_OFFICE_EXTENSION",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        soffice = self._find_libreoffice()
        with tempfile.TemporaryDirectory(prefix="pdfviet_lo_") as tmp:
            tmp_path = Path(tmp)
            profile_dir = tmp_path / "profile"
            out_dir = tmp_path / "out"
            profile_dir.mkdir(parents=True, exist_ok=True)
            out_dir.mkdir(parents=True, exist_ok=True)

            safe_in_name = f"input_{uuid.uuid4().hex[:8]}.{ext}"
            in_path = tmp_path / safe_in_name
            in_path.write_bytes(raw)

            cmd = [
                soffice,
                "--headless",
                "--nologo",
                "--nodefault",
                "--norestore",
                "--nofirststartwizard",
                f"-env:UserInstallation={profile_dir.as_uri()}",
                "--convert-to",
                "pdf",
                "--outdir",
                str(out_dir),
                str(in_path),
            ]
            try:
                proc = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=120,
                    check=False,
                )
            except subprocess.TimeoutExpired as exc:
                raise AppException(
                    message="Chuyển đổi Office sang PDF vượt quá thời gian cho phép (120 giây).",
                    code="LIBREOFFICE_TIMEOUT",
                    status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                ) from exc

            expected_pdf = out_dir / f"{in_path.stem}.pdf"
            if proc.returncode != 0 or not expected_pdf.exists():
                raise AppException(
                    message="LibreOffice không thể chuyển đổi tệp này sang PDF. Vui lòng kiểm tra định dạng tệp.",
                    code="LIBREOFFICE_CONVERT_FAILED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    details={"stderr": (proc.stderr or "")[:300]},
                )
            out_bytes = expected_pdf.read_bytes()

        out_pages = _verify_pdf(out_bytes, label="PDF chuyển đổi từ Office")
        return ConversionOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=None,
            output_page_count=out_pages,
            details={"engine": "libreoffice_headless", "source_type": kind},
        )

    def _pdf_to_word(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ConversionOutput:
        fname, raw = files[0]
        doc = _open_input_pdf(raw, fname)
        try:
            in_pages = doc.page_count
            selectable_chars = sum(len((page.get_text("text") or "").strip()) for page in doc)
        finally:
            doc.close()

        # Nếu là PDF scan (gần như không có lớp văn bản) -> tự động chạy OCR sang Word tiếng Việt
        if selectable_chars < 20:
            ocr_out = OcrEngine().process(
                tool_slug="ocr-to-word",
                files=[(fname, raw)],
                options={"lang": options.get("lang", "vie+eng"), "dpi": options.get("dpi", 250), "denoise": True},
            )
            return ConversionOutput(
                data=ocr_out.data,
                filename=f"{_base_stem(fname)}.docx",
                mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                extension="docx",
                input_page_count=in_pages,
                output_page_count=in_pages,
                details={"engine": "ocr_fallback", "ocr_used": True, **ocr_out.details},
            )

        from pdf2docx import Converter

        with tempfile.TemporaryDirectory(prefix="pdfviet_p2w_") as tmp:
            tmp_path = Path(tmp)
            in_pdf = tmp_path / "source.pdf"
            out_docx = tmp_path / "output.docx"
            in_pdf.write_bytes(raw)

            cv = Converter(str(in_pdf))
            try:
                cv.convert(str(out_docx), start=0, end=None)
            finally:
                cv.close()

            if not out_docx.exists() or out_docx.stat().st_size == 0:
                raise AppException(
                    message="Không thể tạo tệp Word từ PDF này.",
                    code="PDF_TO_WORD_FAILED",
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )
            out_bytes = out_docx.read_bytes()

        # Kiểm chứng mở được bằng python-docx
        parsed = docx.Document(io.BytesIO(out_bytes))
        return ConversionOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}.docx",
            mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            extension="docx",
            input_page_count=in_pages,
            output_page_count=in_pages,
            details={
                "engine": "pdf2docx",
                "ocr_used": False,
                "paragraphs": len(parsed.paragraphs),
                "tables": len(parsed.tables),
            },
        )

    def _pdf_to_excel(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ConversionOutput:
        fname, raw = files[0]
        doc = _open_input_pdf(raw, fname)
        wb = openpyxl.Workbook()
        # Xóa sheet mặc định sau khi tạo các sheet thực
        default_ws = wb.active
        sheets_created = 0
        total_rows = 0
        max_cols = 1
        ocr_used = False

        try:
            in_pages = doc.page_count
            selectable_chars = sum(len((p.get_text("text") or "").strip()) for p in doc)

            if selectable_chars < 20:
                # PDF scan -> nhận dạng OCR từng trang và tách cột theo khoảng trắng nhiều dấu cách
                ocr_engine = OcrEngine()
                lang = str(options.get("lang", "vie+eng"))
                ocr_engine.ensure_tesseract_ready(lang=lang)
                ocr_used = True
                import pytesseract

                for p_idx, page in enumerate(doc, start=1):
                    pix = page.get_pixmap(dpi=250)
                    from PIL import Image

                    img = Image.frombytes("RGB" if pix.n < 4 else "RGBA", (pix.width, pix.height), pix.samples).convert("RGB")
                    pre = ocr_engine.preprocess_image(img, denoise=True)
                    txt = (pytesseract.image_to_string(pre, lang=lang, config="--oem 1 --psm 6") or "").strip()
                    ws = wb.create_sheet(title=f"Trang_{p_idx}")
                    sheets_created += 1
                    lines = [ln for ln in txt.splitlines() if ln.strip()]
                    if not lines:
                        ws.append(["(Không có dữ liệu bảng được nhận dạng)"])
                        total_rows += 1
                    else:
                        for ln in lines:
                            cells = [c.strip() for c in re.split(r"\s{2,}|\t|\|", ln.strip()) if c.strip()]
                            if not cells:
                                cells = [ln.strip()]
                            ws.append(cells)
                            total_rows += 1
                            max_cols = max(max_cols, len(cells))
            else:
                for p_idx, page in enumerate(doc, start=1):
                    found_tables = []
                    try:
                        finder = page.find_tables()
                        found_tables = list(finder.tables)
                    except Exception:
                        found_tables = []

                    if found_tables:
                        for t_idx, tbl in enumerate(found_tables, start=1):
                            extracted = tbl.extract() or []
                            title = f"Trang_{p_idx}_Bang_{t_idx}"[:31]
                            ws = wb.create_sheet(title=title)
                            sheets_created += 1
                            for row in extracted:
                                cleaned_row = [(cell or "").strip() if cell is not None else "" for cell in row]
                                ws.append(cleaned_row)
                                total_rows += 1
                                max_cols = max(max_cols, len(cleaned_row))
                    else:
                        # Fallback trích xuất theo dòng văn bản thực tế trên trang
                        txt = (page.get_text("text") or "").strip()
                        if txt:
                            ws = wb.create_sheet(title=f"Trang_{p_idx}"[:31])
                            sheets_created += 1
                            for ln in txt.splitlines():
                                if not ln.strip():
                                    continue
                                cells = [c.strip() for c in re.split(r"\s{2,}|\t", ln.strip()) if c.strip()]
                                ws.append(cells or [ln.strip()])
                                total_rows += 1
                                max_cols = max(max_cols, len(cells or [ln.strip()]))
        finally:
            doc.close()

        if sheets_created == 0:
            default_ws.title = "Du_lieu_PDF"
            default_ws.append(["Không phát hiện dữ liệu bảng hoặc văn bản trong tài liệu."])
            total_rows = 1
        else:
            wb.remove(default_ws)

        buf = io.BytesIO()
        wb.save(buf)
        out_bytes = buf.getvalue()

        # Kiểm chứng XLSX mở được bằng openpyxl
        verified = openpyxl.load_workbook(io.BytesIO(out_bytes), read_only=True)
        sheet_names = list(verified.sheetnames)
        verified.close()

        return ConversionOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}.xlsx",
            mime_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            extension="xlsx",
            input_page_count=in_pages,
            output_page_count=len(sheet_names),
            details={
                "engine": "pymupdf_tables_openpyxl",
                "ocr_used": ocr_used,
                "sheets": len(sheet_names),
                "total_rows": total_rows,
                "max_columns": max_cols,
            },
        )

    def _pdf_to_powerpoint(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ConversionOutput:
        fname, raw = files[0]
        mode = str(options.get("mode", "image")).strip().lower()
        if mode not in {"image", "text"}:
            mode = "image"

        doc = _open_input_pdf(raw, fname)
        prs = Presentation()
        prs.slide_width = Inches(13.333)
        prs.slide_height = Inches(7.5)
        blank_layout = prs.slide_layouts[6]

        try:
            in_pages = doc.page_count
            for idx, page in enumerate(doc, start=1):
                slide = prs.slides.add_slide(blank_layout)
                if mode == "image":
                    pix = page.get_pixmap(dpi=160)
                    img_bytes = pix.tobytes("png")
                    # Căn tỷ lệ vừa khung slide 13.333 x 7.5 inches
                    ratio = min(13.333 / max(1, pix.width), 7.5 / max(1, pix.height))
                    w_in = pix.width * ratio
                    h_in = pix.height * ratio
                    left_in = (13.333 - w_in) / 2
                    top_in = (7.5 - h_in) / 2
                    slide.shapes.add_picture(
                        io.BytesIO(img_bytes),
                        Inches(left_in),
                        Inches(top_in),
                        width=Inches(w_in),
                        height=Inches(h_in),
                    )
                else:
                    text = (page.get_text("text") or "").strip()
                    tx_box = slide.shapes.add_textbox(
                        Inches(0.6), Inches(0.5), Inches(12.1), Inches(6.5)
                    )
                    tf = tx_box.text_frame
                    tf.word_wrap = True
                    title_p = tf.paragraphs[0]
                    title_p.text = f"Trang {idx}"
                    title_p.font.bold = True
                    title_p.font.size = Pt(22)
                    for line in text.splitlines():
                        if not line.strip():
                            continue
                        p = tf.add_paragraph()
                        p.text = line.strip()
                        p.font.size = Pt(14)
        finally:
            doc.close()

        buf = io.BytesIO()
        prs.save(buf)
        out_bytes = buf.getvalue()

        verified = Presentation(io.BytesIO(out_bytes))
        slide_count = len(verified.slides)
        note = (
            "Chế độ ảnh giữ nguyên bố cục: mỗi trang PDF được kết xuất thành slide ảnh sắc nét."
            if mode == "image"
            else "Chế độ trích xuất văn bản: nội dung chữ được đưa vào hộp văn bản có thể chỉnh sửa."
        )
        return ConversionOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}.pptx",
            mime_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            extension="pptx",
            input_page_count=in_pages,
            output_page_count=slide_count,
            details={
                "engine": "python_pptx",
                "conversion_mode": mode,
                "mode_note": note,
                "slides": slide_count,
            },
        )

    def _render_html_with_playwright(
        self,
        *,
        html_content: str | None = None,
        url: str | None = None,
        allow_external_http: bool = False,
    ) -> bytes:
        from playwright.sync_api import sync_playwright

        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
            )
            try:
                context = browser.new_context(
                    java_script_enabled=False,
                    ignore_https_errors=False,
                )
                page = context.new_page()

                def _route_guard(route) -> None:
                    req_url = route.request.url
                    low = req_url.lower()
                    if low.startswith("data:image/") or low == "about:blank":
                        route.continue_()
                        return
                    if low.startswith(("http://", "https://")):
                        if not allow_external_http:
                            route.abort("accessdenied")
                            return
                        try:
                            validate_safe_public_url(req_url)
                            route.continue_()
                        except AppException:
                            route.abort("accessdenied")
                        return
                    # Chặn mọi giao thức cục bộ như file://, ftp://, ws://...
                    route.abort("accessdenied")

                page.route("**/*", _route_guard)
                if url is not None:
                    safe_url = validate_safe_public_url(url)
                    page.goto(safe_url, wait_until="networkidle", timeout=25000)
                else:
                    wrapped = html_content or "<html><body></body></html>"
                    if "<meta charset" not in wrapped.lower():
                        wrapped = (
                            "<!DOCTYPE html><html><head><meta charset='utf-8'>"
                            "<style>body{font-family:'Noto Sans','DejaVu Sans','Liberation Sans',sans-serif;}</style>"
                            "</head><body>"
                            + wrapped
                            + "</body></html>"
                        )
                    page.set_content(wrapped, wait_until="load", timeout=25000)

                return page.pdf(
                    format="A4",
                    print_background=True,
                    margin={"top": "14mm", "bottom": "14mm", "left": "14mm", "right": "14mm"},
                )
            finally:
                browser.close()

    def _html_to_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ConversionOutput:
        fname, raw = files[0]
        target_url = str(options.get("url") or "").strip()

        if target_url:
            out_bytes = self._render_html_with_playwright(url=target_url, allow_external_http=True)
            out_pages = _verify_pdf(out_bytes, label="PDF từ URL")
            return ConversionOutput(
                data=out_bytes,
                filename=f"{_base_stem(fname)}.pdf",
                mime_type="application/pdf",
                extension="pdf",
                input_page_count=None,
                output_page_count=out_pages,
                details={"engine": "playwright_chromium", "ssrf_protected": True, "source": "url"},
            )

        # Kiểm tra HTML từ tệp tải lên
        try:
            html_str = raw.decode("utf-8")
        except UnicodeDecodeError:
            html_str = raw.decode("latin-1", errors="replace")

        out_bytes = self._render_html_with_playwright(
            html_content=html_str,
            allow_external_http=bool(options.get("allow_public_assets", False)),
        )
        out_pages = _verify_pdf(out_bytes, label="PDF từ HTML")
        return ConversionOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=None,
            output_page_count=out_pages,
            details={"engine": "playwright_chromium", "ssrf_protected": True, "source": "html_file"},
        )

    def _find_ghostscript(self) -> str:
        for candidate in ("gs", "gswin64c", "gswin32c"):
            found = shutil.which(candidate)
            if found:
                return found
        raise AppException(
            message="Máy chủ chưa sẵn sàng Ghostscript để chuẩn hóa PDF/A.",
            code="GHOSTSCRIPT_UNAVAILABLE",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    def _pdf_to_pdfa(self, files: list[tuple[str, bytes]], _: dict[str, Any]) -> ConversionOutput:
        fname, raw = files[0]
        doc = _open_input_pdf(raw, fname)
        in_pages = doc.page_count
        doc.close()

        gs_bin = self._find_ghostscript()
        with tempfile.TemporaryDirectory(prefix="pdfviet_pdfa_") as tmp:
            tmp_path = Path(tmp)
            in_path = tmp_path / "input.pdf"
            out_path = tmp_path / "output_pdfa.pdf"
            in_path.write_bytes(raw)

            cmd = [
                gs_bin,
                "-dPDFA=2",
                "-dBATCH",
                "-dNOPAUSE",
                "-dNOOUTERSAVE",
                "-sColorConversionStrategy=RGB",
                "-sProcessColorModel=DeviceRGB",
                "-sDEVICE=pdfwrite",
                "-dPDFACompatibilityPolicy=1",
                f"-sOutputFile={out_path}",
                str(in_path),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120, check=False)
            if proc.returncode != 0 or not out_path.exists():
                raise AppException(
                    message="Ghostscript không thể chuẩn hóa tệp sang PDF/A.",
                    code="PDFA_CONVERSION_FAILED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    details={"stderr": (proc.stderr or "")[:300]},
                )

            verapdf_bin = shutil.which("verapdf")
            verapdf_checked = False
            verapdf_passed: bool | None = None
            if verapdf_bin:
                verapdf_checked = True
                vp = subprocess.run(
                    [verapdf_bin, str(out_path)],
                    capture_output=True,
                    text=True,
                    timeout=60,
                    check=False,
                )
                verapdf_passed = vp.returncode == 0

            out_bytes = out_path.read_bytes()

        out_pages = _verify_pdf(out_bytes, label="PDF/A đầu ra")
        note = (
            f"Đã kiểm định veraPDF: {'Đạt chuẩn' if verapdf_passed else 'Chưa đạt hết tiêu chí'}."
            if verapdf_checked
            else "Đã chuyển đổi sang PDF/A-2b bằng Ghostscript; chưa cài veraPDF trên máy chủ nên không xác nhận chứng chỉ PDF/A tự động."
        )
        return ConversionOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_pdfa.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={
                "engine": "ghostscript_pdfa2",
                "verapdf_checked": verapdf_checked,
                "verapdf_passed": verapdf_passed,
                "note": note,
            },
        )

    def _pdf_to_epub(self, files: list[tuple[str, bytes]], _: dict[str, Any]) -> ConversionOutput:
        fname, raw = files[0]
        doc = _open_input_pdf(raw, fname)
        book = epub.EpubBook()
        title = _base_stem(fname)
        book.set_identifier(str(uuid.uuid4()))
        book.set_title(title)
        book.set_language("vi")
        book.add_author("PDF VIỆT PRO")

        style = epub.EpubItem(
            uid="style_default",
            file_name="style/main.css",
            media_type="text/css",
            content=(
                "body { font-family: 'Noto Sans', 'DejaVu Sans', serif; line-height: 1.6; margin: 5%; }\n"
                "h2 { color: #1769D2; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }\n"
                "p { margin: 0.6em 0; }\n"
                "img { max-width: 100%; height: auto; display: block; margin: 1em auto; }\n"
            ).encode("utf-8"),
        )
        book.add_item(style)

        chapters: list[epub.EpubHtml] = []
        img_counter = 0

        try:
            in_pages = doc.page_count
            for page_idx, page in enumerate(doc, start=1):
                text = (page.get_text("text") or "").strip()
                paras_html = "".join(
                    f"<p>{html.escape(line.strip())}</p>"
                    for line in text.splitlines()
                    if line.strip()
                )
                imgs_html = ""
                for img_info in page.get_images(full=True):
                    xref = img_info[0]
                    try:
                        img_dict = doc.extract_image(xref)
                    except Exception:
                        continue
                    img_bytes = img_dict.get("image")
                    img_ext = img_dict.get("ext", "png").lower()
                    if not img_bytes:
                        continue
                    img_counter += 1
                    img_filename = f"images/p{page_idx}_{img_counter}.{img_ext}"
                    epub_img = epub.EpubItem(
                        uid=f"img_{img_counter}",
                        file_name=img_filename,
                        media_type=f"image/{'jpeg' if img_ext == 'jpg' else img_ext}",
                        content=img_bytes,
                    )
                    book.add_item(epub_img)
                    imgs_html += f"<img src='{img_filename}' alt='Hình trang {page_idx}' />"

                if not paras_html and not imgs_html:
                    paras_html = "<p><em>(Trang trống)</em></p>"

                ch = epub.EpubHtml(
                    title=f"Trang {page_idx}",
                    file_name=f"page_{page_idx:04d}.xhtml",
                    lang="vi",
                )
                ch.content = (
                    f"<html><head><meta charset='utf-8'/>"
                    f"<link rel='stylesheet' href='style/main.css' type='text/css'/></head>"
                    f"<body><h2>Trang {page_idx}</h2>{paras_html}{imgs_html}</body></html>"
                )
                ch.add_item(style)
                book.add_item(ch)
                chapters.append(ch)
        finally:
            doc.close()

        book.toc = tuple(chapters)
        book.add_item(epub.EpubNcx())
        book.add_item(epub.EpubNav())
        book.spine = ["nav", *chapters]

        with tempfile.TemporaryDirectory(prefix="pdfviet_epub_") as tmp:
            out_epub = Path(tmp) / "output.epub"
            epub.write_epub(str(out_epub), book, {})
            out_bytes = out_epub.read_bytes()
            # Kiểm chứng mở lại được bằng EbookLib
            epub.read_epub(str(out_epub))

        return ConversionOutput(
            data=out_bytes,
            filename=f"{title}.epub",
            mime_type="application/epub+zip",
            extension="epub",
            input_page_count=in_pages,
            output_page_count=len(chapters),
            details={"engine": "pymupdf_ebooklib", "chapters": len(chapters), "images": img_counter},
        )

    def _epub_to_pdf(self, files: list[tuple[str, bytes]], _: dict[str, Any]) -> ConversionOutput:
        fname, raw = files[0]
        with tempfile.TemporaryDirectory(prefix="pdfviet_e2p_") as tmp:
            in_epub = Path(tmp) / "input.epub"
            in_epub.write_bytes(raw)
            try:
                book = epub.read_epub(str(in_epub))
            except Exception as exc:
                raise AppException(
                    message=f"Tệp '{fname}' không phải sách EPUB hợp lệ hoặc bị hỏng.",
                    code="INVALID_EPUB",
                    status_code=status.HTTP_400_BAD_REQUEST,
                ) from exc

        # Thu thập ảnh nhúng để thay thế tham chiếu cục bộ an toàn (tránh file:// / SSRF)
        image_data_map: dict[str, str] = {}
        for item in book.get_items_of_type(ITEM_IMAGE):
            b64 = base64.b64encode(item.get_content()).decode("ascii")
            mime = item.media_type or "image/png"
            data_uri = f"data:{mime};base64,{b64}"
            image_data_map[item.get_name()] = data_uri
            image_data_map[os.path.basename(item.get_name())] = data_uri

        css_blocks: list[str] = []
        for css_item in book.get_items_of_type(ITEM_STYLE):
            try:
                css_blocks.append(css_item.get_content().decode("utf-8", errors="replace"))
            except Exception:
                continue

        sections_html: list[str] = []
        for doc_item in book.get_items_of_type(ITEM_DOCUMENT):
            raw_html = doc_item.get_content().decode("utf-8", errors="replace")
            body_match = re.search(r"<body[^>]*>(.*)</body>", raw_html, flags=re.I | re.S)
            fragment = body_match.group(1) if body_match else raw_html
            # Loại bỏ script/iframe và event handler nhằm bảo mật
            fragment = re.sub(r"<script[^>]*>.*?</script>", "", fragment, flags=re.I | re.S)
            fragment = re.sub(r"<iframe[^>]*>.*?</iframe>", "", fragment, flags=re.I | re.S)
            fragment = re.sub(r"\son\w+\s*=\s*(['\"]).*?\1", "", fragment, flags=re.I | re.S)

            def _replace_src(match: re.Match) -> str:
                src_val = match.group(2).lstrip("./")
                mapped = image_data_map.get(src_val) or image_data_map.get(os.path.basename(src_val))
                if mapped:
                    return f'src="{mapped}"'
                return 'src=""'

            fragment = re.sub(r'src\s*=\s*(["\'])(.*?)\1', _replace_src, fragment, flags=re.I)
            sections_html.append(f"<section style='page-break-after: always;'>{fragment}</section>")

        if not sections_html:
            raise AppException(
                message="Tệp EPUB không chứa nội dung văn bản nào.",
                code="EMPTY_EPUB",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        combined_html = (
            "<!DOCTYPE html><html><head><meta charset='utf-8'/>"
            "<style>"
            "body{font-family:'Noto Sans','DejaVu Sans','Liberation Sans',sans-serif;line-height:1.6;color:#0f172a;}"
            "img{max-width:100%;height:auto;}"
            + "\n".join(css_blocks)
            + "</style></head><body>"
            + "".join(sections_html)
            + "</body></html>"
        )
        out_bytes = self._render_html_with_playwright(
            html_content=combined_html, allow_external_http=False
        )
        out_pages = _verify_pdf(out_bytes, label="PDF từ EPUB")
        return ConversionOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=len(sections_html),
            output_page_count=out_pages,
            details={"engine": "ebooklib_playwright", "chapters": len(sections_html)},
        )
