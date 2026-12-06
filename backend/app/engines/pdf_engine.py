from __future__ import annotations

import difflib
import html
import io
import re
import zipfile
from dataclasses import dataclass, field
from typing import Any

import pymupdf
from fastapi import status
from PIL import Image, UnidentifiedImageError
from pypdf import PdfReader, PdfWriter
from pypdf.errors import PdfReadError

from app.core.exceptions import AppException
from app.engines.conversion_engine import ConversionEngine
from app.engines.ocr_engine import OcrEngine


@dataclass
class ProcessedFileOutput:
    data: bytes
    filename: str
    mime_type: str
    extension: str
    input_page_count: int | None
    output_page_count: int | None
    details: dict[str, Any] = field(default_factory=dict)


@dataclass
class SplitPartOutput:
    filename: str
    data: bytes
    page_count: int
    page_label: str


@dataclass
class DetailedSplitResult:
    total_pages: int
    parts: list[SplitPartOutput]
    zip_bytes: bytes | None
    zip_filename: str | None


@dataclass
class PageDiffSummary:
    page_number: int
    similarity_percent: float
    added_lines: list[str]
    removed_lines: list[str]
    is_changed: bool


@dataclass
class DetailedCompareResult:
    total_pages_a: int
    total_pages_b: int
    overall_similarity_percent: float
    changed_pages_count: int
    page_diffs: list[PageDiffSummary]
    report_pdf_bytes: bytes
    report_filename: str


def _parse_page_spec(spec: str, max_pages: int) -> list[int]:
    """Phân tích chuỗi trang (ví dụ '1-3, 5') thành danh sách index 0-based."""
    cleaned = (spec or "").strip()
    if not cleaned:
        raise AppException(
            message="Vui lòng nhập số trang hoặc khoảng trang (ví dụ: 1-3, 5).",
            code="INVALID_PAGE_RANGE",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    pages: list[int] = []
    for part in cleaned.split(","):
        token = part.strip()
        if not token:
            continue
        if "-" in token:
            pieces = token.split("-", 1)
            try:
                start = int(pieces[0].strip())
                end = int(pieces[1].strip())
            except ValueError as exc:
                raise AppException(
                    message=f"Khoảng trang không hợp lệ: '{token}'.",
                    code="INVALID_PAGE_RANGE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                ) from exc
            if start < 1 or end > max_pages or start > end:
                raise AppException(
                    message=f"Khoảng trang '{token}' nằm ngoài phạm vi 1–{max_pages}.",
                    code="PAGE_OUT_OF_RANGE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            pages.extend(range(start - 1, end))
        else:
            try:
                num = int(token)
            except ValueError as exc:
                raise AppException(
                    message=f"Số trang không hợp lệ: '{token}'.",
                    code="INVALID_PAGE_RANGE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                ) from exc
            if num < 1 or num > max_pages:
                raise AppException(
                    message=f"Trang {num} nằm ngoài phạm vi 1–{max_pages}.",
                    code="PAGE_OUT_OF_RANGE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            pages.append(num - 1)

    if not pages:
        raise AppException(
            message="Không có trang hợp lệ nào được chọn.",
            code="INVALID_PAGE_RANGE",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    return pages


def _open_pdf_doc(raw_bytes: bytes, filename: str, allow_encrypted: bool = False) -> pymupdf.Document:
    if not raw_bytes or not raw_bytes.lstrip().startswith(b"%PDF-"):
        raise AppException(
            message=f"Tệp '{filename}' không phải tệp PDF hợp lệ (%PDF-).",
            code="INVALID_PDF_SIGNATURE",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    try:
        doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
    except Exception as exc:
        raise AppException(
            message=f"Không thể đọc tệp PDF '{filename}'. Tệp có thể bị hỏng.",
            code="CORRUPTED_PDF",
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc

    if doc.needs_pass and not allow_encrypted:
        doc.close()
        raise AppException(
            message=f"Tệp '{filename}' đang đặt mật khẩu. Vui lòng dùng công cụ Mở khóa PDF trước.",
            code="PDF_ENCRYPTED",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    if not doc.needs_pass and doc.page_count <= 0:
        doc.close()
        raise AppException(
            message=f"Tệp PDF '{filename}' không có trang nào.",
            code="PDF_NO_PAGES",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    return doc


def _verify_pdf_output(out_bytes: bytes, password: str | None = None) -> int:
    """Kiểm tra file PDF đầu ra thực sự đọc được và không rỗng."""
    if not out_bytes or not out_bytes.lstrip().startswith(b"%PDF-"):
        raise AppException(
            message="Lỗi hệ thống: tệp PDF đầu ra không hợp lệ.",
            code="INVALID_OUTPUT_PDF",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
    doc = pymupdf.open(stream=out_bytes, filetype="pdf")
    try:
        if doc.needs_pass and password:
            if not doc.authenticate(password):
                raise AppException(
                    message="Lỗi kiểm chứng mật khẩu tệp PDF đầu ra.",
                    code="INVALID_OUTPUT_PDF",
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )
        count = doc.page_count
        if count <= 0:
            raise AppException(
                message="Tệp PDF đầu ra bị rỗng trang.",
                code="EMPTY_OUTPUT_PDF",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return count
    finally:
        doc.close()


def _base_stem(filename: str) -> str:
    clean = filename.replace("\\", "/").split("/")[-1]
    if "." in clean:
        return clean.rsplit(".", 1)[0]
    return clean or "tai-lieu"


class PdfEngine:
    """Engine xử lý PDF, hình ảnh và văn bản thực tế bằng PyMuPDF, pypdf và Pillow."""

    def process(
        self,
        tool_slug: str,
        files: list[tuple[str, bytes]],
        options: dict[str, Any],
    ) -> ProcessedFileOutput:
        if not files:
            raise AppException(
                message="Vui lòng tải lên ít nhất một tệp hợp lệ.",
                code="NO_FILES_PROVIDED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        handlers = {
            # Nhóm 3: Ghép & Tách
            "merge-pdf": self._merge_pdf,
            "split-each-page": self._split_each_page,
            "split-page-range": self._split_page_range,
            "extract-pages": self._extract_pages,
            "split-multi-files": self._split_multi_files,
            "batch-reorder-pages": self._reorder_pages,
            "batch-rotate-pages": self._rotate_pages,
            # Nhóm 4: Nén & Tối ưu
            "compress-light": lambda fls, opt: self._compress_pdf(fls, opt, level="light"),
            "compress-medium": lambda fls, opt: self._compress_pdf(fls, opt, level="medium"),
            "compress-strong": lambda fls, opt: self._compress_pdf(fls, opt, level="strong"),
            "compress-images-pdf": lambda fls, opt: self._compress_pdf(fls, opt, level="images"),
            "optimize-pdf": lambda fls, opt: self._compress_pdf(fls, opt, level="optimize"),
            # Nhóm 2: Chỉnh sửa PDF
            "add-text-pdf": self._add_text_pdf,
            "add-image-pdf": self._add_image_pdf,
            "annotate-pdf": self._annotate_pdf,
            "highlight-pdf": self._highlight_pdf,
            "rotate-page-pdf": self._rotate_pages,
            "delete-page-pdf": self._delete_pages,
            "reorder-page-pdf": self._reorder_pages,
            "page-numbers-pdf": self._page_numbers_pdf,
            "crop-page-pdf": self._crop_page_pdf,
            # Nhóm 5: Bảo mật PDF
            "protect-pdf": self._protect_pdf,
            "unlock-pdf": self._unlock_pdf,
            "redact-pdf": self._redact_pdf,
            "watermark-pdf": self._watermark_pdf,
            "flatten-pdf": self._flatten_pdf,
            # Nhóm 1: Chuyển đổi PDF/Ảnh/TXT
            "word-to-pdf": self._run_conversion("word-to-pdf"),
            "excel-to-pdf": self._run_conversion("excel-to-pdf"),
            "powerpoint-to-pdf": self._run_conversion("powerpoint-to-pdf"),
            "pdf-to-word": self._run_conversion("pdf-to-word"),
            "pdf-to-excel": self._run_conversion("pdf-to-excel"),
            "pdf-to-powerpoint": self._run_conversion("pdf-to-powerpoint"),
            "html-to-pdf": self._run_conversion("html-to-pdf"),
            "pdf-to-pdfa": self._run_conversion("pdf-to-pdfa"),
            "pdf-to-epub": self._run_conversion("pdf-to-epub"),
            "epub-to-pdf": self._run_conversion("epub-to-pdf"),
            "pdf-to-jpg": lambda fls, opt: self._pdf_to_images(fls, opt, fmt="jpg"),
            "pdf-to-png": lambda fls, opt: self._pdf_to_images(fls, opt, fmt="png"),
            "jpg-to-pdf": lambda fls, opt: self._images_to_pdf(fls, expected_exts=(".jpg", ".jpeg")),
            "png-to-pdf": lambda fls, opt: self._images_to_pdf(fls, expected_exts=(".png",)),
            "txt-to-pdf": self._txt_to_pdf,
            # Nhóm 6: OCR tiếng Việt
            "ocr-scanned-pdf": self._run_ocr("ocr-scanned-pdf"),
            "ocr-image": self._run_ocr("ocr-image"),
            "ocr-to-word": self._run_ocr("ocr-to-word"),
            "ocr-searchable-pdf": self._run_ocr("ocr-searchable-pdf"),
            # So sánh tài liệu PDF
            "compare-pdf": self._compare_pdf_output,
        }

        handler = handlers.get(tool_slug)
        if handler is None:
            raise AppException(
                message=f"Công cụ '{tool_slug}' chưa được kích hoạt ở giai đoạn hiện tại.",
                code="TOOL_NOT_IMPLEMENTED",
                status_code=status.HTTP_501_NOT_IMPLEMENTED,
            )
        return handler(files, options)

    @staticmethod
    def _run_ocr(tool_slug: str):
        def _runner(files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
            ocr_out = OcrEngine().process(tool_slug=tool_slug, files=files, options=options)
            return ProcessedFileOutput(
                data=ocr_out.data,
                filename=ocr_out.filename,
                mime_type=ocr_out.mime_type,
                extension=ocr_out.extension,
                input_page_count=ocr_out.input_page_count,
                output_page_count=ocr_out.output_page_count,
                details=ocr_out.details,
            )

        return _runner

    @staticmethod
    def _run_conversion(tool_slug: str):
        def _runner(files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
            conv_out = ConversionEngine().process(tool_slug=tool_slug, files=files, options=options)
            return ProcessedFileOutput(
                data=conv_out.data,
                filename=conv_out.filename,
                mime_type=conv_out.mime_type,
                extension=conv_out.extension,
                input_page_count=conv_out.input_page_count,
                output_page_count=conv_out.output_page_count,
                details=conv_out.details,
            )

        return _runner

    def _merge_pdf(self, files: list[tuple[str, bytes]], _: dict[str, Any]) -> ProcessedFileOutput:
        if len(files) < 2:
            raise AppException(
                message="Chức năng Ghép PDF cần ít nhất 2 tệp PDF.",
                code="MERGE_REQUIRES_TWO_FILES",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        merged = pymupdf.open()
        total_in_pages = 0
        try:
            for fname, raw in files:
                src = _open_pdf_doc(raw, fname)
                try:
                    total_in_pages += src.page_count
                    merged.insert_pdf(src)
                finally:
                    src.close()
            out_bytes = merged.tobytes(deflate=True, garbage=3)
        finally:
            merged.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(files[0][0])}_ghep.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=total_in_pages,
            output_page_count=out_pages,
            details={"merged_file_count": len(files)},
        )

    def _split_each_page(self, files: list[tuple[str, bytes]], _: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        src = _open_pdf_doc(raw, fname)
        stem = _base_stem(fname)
        zip_buf = io.BytesIO()
        try:
            in_pages = src.page_count
            with zipfile.ZipFile(zip_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for idx in range(in_pages):
                    single = pymupdf.open()
                    try:
                        single.insert_pdf(src, from_page=idx, to_page=idx)
                        part_bytes = single.tobytes(deflate=True)
                    finally:
                        single.close()
                    _verify_pdf_output(part_bytes)
                    zf.writestr(f"{stem}_trang_{idx + 1}.pdf", part_bytes)
        finally:
            src.close()
        return ProcessedFileOutput(
            data=zip_buf.getvalue(),
            filename=f"{stem}_tach_tung_trang.zip",
            mime_type="application/zip",
            extension="zip",
            input_page_count=in_pages,
            output_page_count=in_pages,
            details={"output_files_in_zip": in_pages},
        )

    def _split_page_range(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        return self._extract_pages(files, options, suffix="tach_khoang_trang")

    def _extract_pages(
        self,
        files: list[tuple[str, bytes]],
        options: dict[str, Any],
        suffix: str = "trich_xuat",
    ) -> ProcessedFileOutput:
        fname, raw = files[0]
        src = _open_pdf_doc(raw, fname)
        try:
            in_pages = src.page_count
            selected = _parse_page_spec(str(options.get("page_range", "1")), in_pages)
            out_doc = pymupdf.open()
            try:
                for page_idx in selected:
                    out_doc.insert_pdf(src, from_page=page_idx, to_page=page_idx)
                out_bytes = out_doc.tobytes(deflate=True, garbage=3)
            finally:
                out_doc.close()
        finally:
            src.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_{suffix}.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"selected_pages": [p + 1 for p in selected]},
        )

    def _split_multi_files(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        try:
            pages_per_file = int(options.get("pages_per_file", 1))
        except (TypeError, ValueError) as exc:
            raise AppException(
                message="Số trang mỗi tệp phải là số nguyên dương.",
                code="INVALID_PAGES_PER_FILE",
                status_code=status.HTTP_400_BAD_REQUEST,
            ) from exc
        if pages_per_file < 1:
            raise AppException(
                message="Số trang mỗi tệp phải lớn hơn hoặc bằng 1.",
                code="INVALID_PAGES_PER_FILE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        src = _open_pdf_doc(raw, fname)
        stem = _base_stem(fname)
        zip_buf = io.BytesIO()
        parts_count = 0
        try:
            in_pages = src.page_count
            with zipfile.ZipFile(zip_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for start in range(0, in_pages, pages_per_file):
                    end = min(start + pages_per_file - 1, in_pages - 1)
                    part_doc = pymupdf.open()
                    try:
                        part_doc.insert_pdf(src, from_page=start, to_page=end)
                        part_bytes = part_doc.tobytes(deflate=True)
                    finally:
                        part_doc.close()
                    _verify_pdf_output(part_bytes)
                    parts_count += 1
                    zf.writestr(f"{stem}_phan_{parts_count}.pdf", part_bytes)
        finally:
            src.close()

        return ProcessedFileOutput(
            data=zip_buf.getvalue(),
            filename=f"{stem}_chia_{parts_count}_phan.zip",
            mime_type="application/zip",
            extension="zip",
            input_page_count=in_pages,
            output_page_count=in_pages,
            details={"parts_count": parts_count, "pages_per_file": pages_per_file},
        )

    @staticmethod
    def inspect_pdf_pages(raw_bytes: bytes, filename: str) -> int:
        doc = _open_pdf_doc(raw_bytes, filename)
        try:
            return doc.page_count
        finally:
            doc.close()

    @staticmethod
    def render_page_thumbnail_png(
        raw_bytes: bytes, filename: str, page_number: int, dpi: int = 84
    ) -> bytes:
        doc = _open_pdf_doc(raw_bytes, filename)
        try:
            if page_number < 1 or page_number > doc.page_count:
                raise AppException(
                    message=f"Trang {page_number} nằm ngoài phạm vi 1–{doc.page_count}.",
                    code="PAGE_OUT_OF_RANGE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            page = doc[page_number - 1]
            safe_dpi = max(48, min(144, dpi))
            pix = page.get_pixmap(dpi=safe_dpi, alpha=False)
            return pix.tobytes("png")
        finally:
            doc.close()

    @staticmethod
    def _build_slice_bytes(src: pymupdf.Document, zero_based_pages: list[int], compress: bool) -> bytes:
        out_doc = pymupdf.open()
        try:
            for p_idx in zero_based_pages:
                out_doc.insert_pdf(src, from_page=p_idx, to_page=p_idx)
            if compress:
                return out_doc.tobytes(deflate=True, garbage=3)
            return out_doc.tobytes()
        finally:
            out_doc.close()

    @staticmethod
    def _sanitize_output_prefix(prefix: str | None, fallback_filename: str) -> str:
        raw = (prefix or "").strip()
        if not raw:
            return _base_stem(fallback_filename)
        cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", raw).strip(". ")
        return cleaned[:100] or _base_stem(fallback_filename)

    def split_detailed(
        self,
        raw_bytes: bytes,
        filename: str,
        mode: str,
        ranges: list[dict[str, int]] | None = None,
        exclude_pages: str = "",
        custom_range: str = "",
        pages_per_file: int = 1,
        output_prefix: str | None = None,
        compress: bool = True,
    ) -> DetailedSplitResult:
        src = _open_pdf_doc(raw_bytes, filename)
        prefix = self._sanitize_output_prefix(output_prefix, filename)
        parts: list[SplitPartOutput] = []

        try:
            total_pages = src.page_count
            groups: list[tuple[list[int], str, str]] = []

            if mode == "ranges":
                if not ranges:
                    raise AppException(
                        message="Vui lòng thêm ít nhất 1 khoảng trang cần tách.",
                        code="EMPTY_SPLIT_RANGES",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                for idx, item in enumerate(ranges, start=1):
                    try:
                        start_p = int(item.get("from_page", 0))
                        end_p = int(item.get("to_page", 0))
                    except (TypeError, ValueError) as exc:
                        raise AppException(
                            message=f"Khoảng trang #{idx} không hợp lệ.",
                            code="INVALID_PAGE_RANGE",
                            status_code=status.HTTP_400_BAD_REQUEST,
                        ) from exc
                    if start_p < 1 or end_p > total_pages or start_p > end_p:
                        raise AppException(
                            message=f"Khoảng trang {start_p}-{end_p} nằm ngoài phạm vi 1–{total_pages}.",
                            code="PAGE_OUT_OF_RANGE",
                            status_code=status.HTTP_400_BAD_REQUEST,
                        )
                    label = f"Trang {start_p}" if start_p == end_p else f"Trang {start_p}-{end_p}"
                    fname_part = f"{prefix}_phan_{idx}_trang_{start_p}_{end_p}.pdf" if start_p != end_p else f"{prefix}_phan_{idx}_trang_{start_p}.pdf"
                    groups.append((list(range(start_p - 1, end_p)), label, fname_part))

            elif mode == "each_page":
                excluded_set: set[int] = set()
                if exclude_pages.strip():
                    excluded_set = set(_parse_page_spec(exclude_pages, total_pages))
                for p_idx in range(total_pages):
                    if p_idx in excluded_set:
                        continue
                    page_num = p_idx + 1
                    groups.append(([p_idx], f"Trang {page_num}", f"{prefix}_trang_{page_num}.pdf"))
                if not groups:
                    raise AppException(
                        message="Bạn đã loại trừ toàn bộ số trang, không còn trang nào để tách.",
                        code="ALL_PAGES_EXCLUDED",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )

            elif mode == "custom":
                spec = custom_range.strip()
                if not spec:
                    raise AppException(
                        message="Vui lòng nhập khoảng trang tùy chỉnh (ví dụ: 1-3, 5, 7-9).",
                        code="EMPTY_CUSTOM_RANGE",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                segments = [s.strip() for s in spec.split(",") if s.strip()]
                for idx, seg in enumerate(segments, start=1):
                    seg_pages = _parse_page_spec(seg, total_pages)
                    safe_seg = re.sub(r"[^0-9\-]", "_", seg)
                    groups.append((seg_pages, f"Khoảng {seg}", f"{prefix}_tuy_chinh_{idx}_tr_{safe_seg}.pdf"))

            elif mode == "fixed_group":
                try:
                    group_size = int(pages_per_file)
                except (TypeError, ValueError) as exc:
                    raise AppException(
                        message="Số trang mỗi nhóm phải là số nguyên dương.",
                        code="INVALID_PAGES_PER_FILE",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    ) from exc
                if group_size < 1 or group_size > total_pages:
                    raise AppException(
                        message=f"Số trang mỗi file phải nằm trong khoảng 1–{total_pages}.",
                        code="INVALID_PAGES_PER_FILE",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                for idx, start in enumerate(range(0, total_pages, group_size), start=1):
                    end = min(start + group_size - 1, total_pages - 1)
                    label = f"Trang {start + 1}-{end + 1}" if start != end else f"Trang {start + 1}"
                    groups.append(
                        (list(range(start, end + 1)), label, f"{prefix}_nhom_{idx}_tr_{start + 1}_{end + 1}.pdf")
                    )
            else:
                raise AppException(
                    message=f"Chế độ tách '{mode}' không được hỗ trợ.",
                    code="INVALID_SPLIT_MODE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )

            zip_buf = io.BytesIO()
            with zipfile.ZipFile(zip_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for page_list, label, part_filename in groups:
                    part_bytes = self._build_slice_bytes(src, page_list, compress=compress)
                    verified_pages = _verify_pdf_output(part_bytes)
                    parts.append(
                        SplitPartOutput(
                            filename=part_filename,
                            data=part_bytes,
                            page_count=verified_pages,
                            page_label=label,
                        )
                    )
                    zf.writestr(part_filename, part_bytes)
        finally:
            src.close()

        zip_bytes = zip_buf.getvalue() if parts else None
        zip_name = f"{prefix}_tach_pdf.zip" if parts else None
        return DetailedSplitResult(
            total_pages=total_pages,
            parts=parts,
            zip_bytes=zip_bytes,
            zip_filename=zip_name,
        )

    def _reorder_pages(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        src = _open_pdf_doc(raw, fname)
        try:
            in_pages = src.page_count
            order_spec = str(options.get("page_order") or options.get("page_range") or "")
            if not order_spec.strip():
                selected = list(reversed(range(in_pages)))
            else:
                selected = _parse_page_spec(order_spec, in_pages)
            out_doc = pymupdf.open()
            try:
                for idx in selected:
                    out_doc.insert_pdf(src, from_page=idx, to_page=idx)
                out_bytes = out_doc.tobytes(deflate=True, garbage=3)
            finally:
                out_doc.close()
        finally:
            src.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_sap_xep.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"new_order": [p + 1 for p in selected]},
        )

    def _rotate_pages(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        try:
            angle = int(options.get("angle", 90))
        except (TypeError, ValueError) as exc:
            raise AppException(
                message="Góc xoay phải là 90, 180 hoặc 270 độ.",
                code="INVALID_ANGLE",
                status_code=status.HTTP_400_BAD_REQUEST,
            ) from exc
        if angle % 90 != 0 or angle == 0:
            raise AppException(
                message="Góc xoay hợp lệ là 90, 180 hoặc 270 độ.",
                code="INVALID_ANGLE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        doc = _open_pdf_doc(raw, fname)
        try:
            in_pages = doc.page_count
            range_str = str(options.get("page_range", "")).strip()
            target_indices = (
                _parse_page_spec(range_str, in_pages) if range_str else list(range(in_pages))
            )
            for idx in target_indices:
                page = doc[idx]
                page.set_rotation((page.rotation + angle) % 360)
            out_bytes = doc.tobytes(deflate=True, garbage=2)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_xoay_{angle}.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"angle": angle, "rotated_pages": [p + 1 for p in target_indices]},
        )

    def _delete_pages(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        doc = _open_pdf_doc(raw, fname)
        try:
            in_pages = doc.page_count
            to_delete = set(_parse_page_spec(str(options.get("page_range", "")), in_pages))
            if len(to_delete) >= in_pages:
                raise AppException(
                    message="Không thể xóa toàn bộ số trang của tệp PDF.",
                    code="CANNOT_DELETE_ALL_PAGES",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            keep_indices = [i for i in range(in_pages) if i not in to_delete]
            doc.select(keep_indices)
            out_bytes = doc.tobytes(deflate=True, garbage=3)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_da_xoa_trang.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"deleted_pages": sorted(p + 1 for p in to_delete)},
        )

    def _compress_pdf(
        self,
        files: list[tuple[str, bytes]],
        options: dict[str, Any],
        level: str,
    ) -> ProcessedFileOutput:
        fname, raw = files[0]
        doc = _open_pdf_doc(raw, fname)
        try:
            in_pages = doc.page_count
            if level in ("medium", "strong", "images"):
                dpi_target = 120 if level == "medium" else (85 if level == "strong" else int(options.get("dpi", 100)))
                quality = 75 if level == "medium" else (45 if level == "strong" else int(options.get("quality", 65)))
                dpi_target = max(50, min(250, dpi_target))
                dpi_threshold = dpi_target + 30
                quality = max(25, min(95, quality))
                doc.rewrite_images(
                    dpi_threshold=dpi_threshold,
                    dpi_target=dpi_target,
                    quality=quality,
                )

            out_bytes = doc.tobytes(
                garbage=4,
                clean=True,
                deflate=True,
                deflate_images=True,
                deflate_fonts=True,
            )
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_nen_{level}.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"compression_level": level},
        )

    def _add_text_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        text = str(options.get("text", "")).strip()
        if not text:
            raise AppException(
                message="Vui lòng nhập nội dung văn bản cần chèn vào PDF.",
                code="TEXT_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        x = float(options.get("x", 48))
        y = float(options.get("y", 48))
        font_size = max(8, min(72, int(options.get("font_size", 14))))

        doc = _open_pdf_doc(raw, fname)
        try:
            in_pages = doc.page_count
            range_str = str(options.get("page_range", "1")).strip()
            target_indices = _parse_page_spec(range_str, in_pages)
            safe_html = html.escape(text).replace("\n", "<br/>")
            for idx in target_indices:
                page = doc[idx]
                rect = pymupdf.Rect(x, y, max(x + 250, page.rect.width - 36), min(y + 180, page.rect.height - 24))
                page.insert_htmlbox(
                    rect,
                    f"<div style='font-family:sans-serif;font-size:{font_size}px;color:#0F172A;'>{safe_html}</div>",
                )
            out_bytes = doc.tobytes(deflate=True, garbage=2)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_them_chu.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"inserted_text": text[:80]},
        )

    def _add_image_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        if len(files) < 2:
            raise AppException(
                message="Vui lòng chọn 1 tệp PDF trước và 1 tệp ảnh (JPG/PNG) thứ hai để chèn vào PDF.",
                code="IMAGE_FILE_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        pdf_name, pdf_bytes = files[0]
        img_name, img_bytes = files[1]
        try:
            with Image.open(io.BytesIO(img_bytes)) as img:
                img.verify()
        except (UnidentifiedImageError, Exception) as exc:
            raise AppException(
                message=f"Tệp ảnh '{img_name}' không hợp lệ.",
                code="INVALID_IMAGE",
                status_code=status.HTTP_400_BAD_REQUEST,
            ) from exc

        doc = _open_pdf_doc(pdf_bytes, pdf_name)
        try:
            in_pages = doc.page_count
            target_indices = _parse_page_spec(str(options.get("page_range", "1")), in_pages)
            x = float(options.get("x", 50))
            y = float(options.get("y", 50))
            width = float(options.get("width", 160))
            height = float(options.get("height", 120))
            rect = pymupdf.Rect(x, y, x + width, y + height)
            for idx in target_indices:
                doc[idx].insert_image(rect, stream=img_bytes)
            out_bytes = doc.tobytes(deflate=True, garbage=2)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(pdf_name)}_chen_anh.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"image_name": img_name},
        )

    def _annotate_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        note = str(options.get("text", "")).strip()
        if not note:
            raise AppException(
                message="Vui lòng nhập nội dung ghi chú.",
                code="NOTE_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        doc = _open_pdf_doc(raw, fname)
        try:
            in_pages = doc.page_count
            target_indices = _parse_page_spec(str(options.get("page_range", "1")), in_pages)
            for idx in target_indices:
                doc[idx].add_text_annot(pymupdf.Point(48, 48), note)
            out_bytes = doc.tobytes(deflate=True, garbage=2)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_ghi_chu.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
        )

    def _highlight_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        keyword = str(options.get("keyword") or options.get("text") or "").strip()
        if not keyword:
            raise AppException(
                message="Vui lòng nhập từ khóa cần tô sáng trong PDF.",
                code="KEYWORD_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        doc = _open_pdf_doc(raw, fname)
        matches = 0
        try:
            in_pages = doc.page_count
            for page in doc:
                quads = page.search_for(keyword)
                if quads:
                    page.add_highlight_annot(quads)
                    matches += len(quads)
            out_bytes = doc.tobytes(deflate=True, garbage=2)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_to_sang.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"keyword": keyword, "highlighted_matches": matches},
        )

    def _page_numbers_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        position = str(options.get("position", "bottom"))
        doc = _open_pdf_doc(raw, fname)
        try:
            in_pages = doc.page_count
            for idx, page in enumerate(doc):
                rect = page.rect
                y_pos = rect.height - 32 if position == "bottom" else 16
                box = pymupdf.Rect(0, y_pos, rect.width, y_pos + 24)
                page.insert_htmlbox(
                    box,
                    f"<div style='text-align:center;font-family:sans-serif;font-size:11px;color:#334155;'>Trang {idx + 1} / {in_pages}</div>",
                )
            out_bytes = doc.tobytes(deflate=True, garbage=2)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_danh_so_trang.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
        )

    def _crop_page_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        margin = max(0.0, min(150.0, float(options.get("margin_pt", 24))))
        doc = _open_pdf_doc(raw, fname)
        try:
            in_pages = doc.page_count
            for page in doc:
                r = page.rect
                new_box = pymupdf.Rect(
                    r.x0 + margin,
                    r.y0 + margin,
                    max(r.x0 + margin + 50, r.x1 - margin),
                    max(r.y0 + margin + 50, r.y1 - margin),
                )
                page.set_cropbox(new_box)
            out_bytes = doc.tobytes(deflate=True, garbage=2)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_cat_le.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"margin_pt": margin},
        )

    def _protect_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        password = str(options.get("password", ""))
        if len(password) < 4:
            raise AppException(
                message="Mật khẩu bảo vệ PDF phải có ít nhất 4 ký tự.",
                code="WEAK_PDF_PASSWORD",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        doc = _open_pdf_doc(raw, fname)
        try:
            in_pages = doc.page_count
            out_bytes = doc.tobytes(
                encryption=pymupdf.PDF_ENCRYPT_AES_256,
                user_pw=password,
                owner_pw=password,
                permissions=int(pymupdf.PDF_PERM_PRINT | pymupdf.PDF_PERM_COPY),
            )
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes, password=password)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_bao_mat.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"encryption": "AES-256"},
        )

    def _unlock_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        password = str(options.get("password", ""))
        try:
            reader = PdfReader(io.BytesIO(raw))
        except PdfReadError as exc:
            raise AppException(
                message=f"Tệp '{fname}' không hợp lệ hoặc bị hỏng.",
                code="CORRUPTED_PDF",
                status_code=status.HTTP_400_BAD_REQUEST,
            ) from exc

        if reader.is_encrypted:
            if not password or reader.decrypt(password) == 0:
                raise AppException(
                    message="Mật khẩu mở khóa PDF không đúng.",
                    code="WRONG_PDF_PASSWORD",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )

        writer = PdfWriter()
        for page in reader.pages:
            writer.add_page(page)
        out_buf = io.BytesIO()
        writer.write(out_buf)
        out_bytes = out_buf.getvalue()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_mo_khoa.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=len(reader.pages),
            output_page_count=out_pages,
        )

    def _redact_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        """Che nội dung nhạy cảm THỰC SỰ: xóa văn bản khỏi luồng dữ liệu PDF, không chỉ phủ hộp đen."""
        fname, raw = files[0]
        keyword = str(options.get("keyword") or options.get("text") or "").strip()
        if not keyword:
            raise AppException(
                message="Vui lòng nhập từ khóa hoặc chuỗi nhạy cảm cần xóa vĩnh viễn khỏi PDF.",
                code="REDACT_KEYWORD_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        doc = _open_pdf_doc(raw, fname)
        removed_count = 0
        try:
            in_pages = doc.page_count
            for page in doc:
                rects = page.search_for(keyword)
                for rect in rects:
                    page.add_redact_annot(rect, fill=(0, 0, 0))
                    removed_count += 1
                if rects:
                    page.apply_redactions()
            out_bytes = doc.tobytes(deflate=True, garbage=4)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_da_che.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"redacted_occurrences": removed_count},
        )

    def _watermark_pdf(self, files: list[tuple[str, bytes]], options: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        watermark_text = str(options.get("text") or "PDF VIỆT PRO").strip()
        doc = _open_pdf_doc(raw, fname)
        try:
            in_pages = doc.page_count
            safe_wm = html.escape(watermark_text)
            for page in doc:
                rect = page.rect
                box = pymupdf.Rect(rect.width * 0.15, rect.height * 0.4, rect.width * 0.85, rect.height * 0.6)
                page.insert_htmlbox(
                    box,
                    (
                        "<div style='text-align:center;font-family:sans-serif;font-size:28px;"
                        "font-weight:bold;color:rgba(23,105,210,0.28);'>"
                        f"{safe_wm}</div>"
                    ),
                )
            out_bytes = doc.tobytes(deflate=True, garbage=2)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_watermark.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
            details={"watermark": watermark_text},
        )

    def _flatten_pdf(self, files: list[tuple[str, bytes]], _: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        doc = _open_pdf_doc(raw, fname)
        try:
            in_pages = doc.page_count
            doc.bake(annots=True, widgets=True)
            out_bytes = doc.tobytes(deflate=True, garbage=3)
        finally:
            doc.close()
        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}_lam_phang.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=in_pages,
            output_page_count=out_pages,
        )

    def _pdf_to_images(
        self,
        files: list[tuple[str, bytes]],
        options: dict[str, Any],
        fmt: str,
    ) -> ProcessedFileOutput:
        fname, raw = files[0]
        dpi = max(72, min(300, int(options.get("dpi", 150))))
        doc = _open_pdf_doc(raw, fname)
        stem = _base_stem(fname)
        zip_buf = io.BytesIO()
        try:
            in_pages = doc.page_count
            with zipfile.ZipFile(zip_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for idx, page in enumerate(doc):
                    pix = page.get_pixmap(dpi=dpi)
                    img = Image.frombytes("RGB" if pix.n < 4 else "RGBA", (pix.width, pix.height), pix.samples)
                    img_buf = io.BytesIO()
                    if fmt == "jpg":
                        img.convert("RGB").save(img_buf, format="JPEG", quality=88)
                    else:
                        img.save(img_buf, format="PNG")
                    zf.writestr(f"{stem}_trang_{idx + 1}.{fmt}", img_buf.getvalue())
        finally:
            doc.close()
        return ProcessedFileOutput(
            data=zip_buf.getvalue(),
            filename=f"{stem}_anh_{fmt}.zip",
            mime_type="application/zip",
            extension="zip",
            input_page_count=in_pages,
            output_page_count=in_pages,
            details={"image_format": fmt, "dpi": dpi},
        )

    def _images_to_pdf(
        self,
        files: list[tuple[str, bytes]],
        expected_exts: tuple[str, ...],
    ) -> ProcessedFileOutput:
        pil_images: list[Image.Image] = []
        try:
            for fname, raw in files:
                if not fname.lower().endswith(expected_exts):
                    raise AppException(
                        message=f"Tệp '{fname}' không đúng định dạng ảnh {', '.join(expected_exts)}.",
                        code="INVALID_IMAGE_EXTENSION",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                try:
                    img = Image.open(io.BytesIO(raw))
                    pil_images.append(img.convert("RGB"))
                except (UnidentifiedImageError, Exception) as exc:
                    raise AppException(
                        message=f"Tệp ảnh '{fname}' bị hỏng hoặc không đọc được.",
                        code="CORRUPTED_IMAGE",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    ) from exc

            out_buf = io.BytesIO()
            pil_images[0].save(
                out_buf,
                format="PDF",
                save_all=True,
                append_images=pil_images[1:],
            )
            out_bytes = out_buf.getvalue()
        finally:
            for im in pil_images:
                im.close()

        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(files[0][0])}.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=len(files),
            output_page_count=out_pages,
        )

    def _txt_to_pdf(self, files: list[tuple[str, bytes]], _: dict[str, Any]) -> ProcessedFileOutput:
        fname, raw = files[0]
        if not raw:
            raise AppException(
                message="Tệp văn bản bị rỗng.",
                code="EMPTY_FILE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise AppException(
                message="Tệp TXT phải được mã hóa UTF-8 hợp lệ.",
                code="INVALID_TEXT_ENCODING",
                status_code=status.HTTP_400_BAD_REQUEST,
            ) from exc

        doc = pymupdf.open()
        try:
            lines = text.splitlines() or [""]
            chunk_size = 38
            for start in range(0, len(lines), chunk_size):
                page = doc.new_page()
                chunk_html = "<br/>".join(html.escape(line) or "&nbsp;" for line in lines[start : start + chunk_size])
                page.insert_htmlbox(
                    pymupdf.Rect(42, 42, page.rect.width - 42, page.rect.height - 42),
                    f"<div style='font-family:sans-serif;font-size:12px;line-height:1.5;color:#0F172A;'>{chunk_html}</div>",
                )
            out_bytes = doc.tobytes(deflate=True, garbage=2)
        finally:
            doc.close()

        out_pages = _verify_pdf_output(out_bytes)
        return ProcessedFileOutput(
            data=out_bytes,
            filename=f"{_base_stem(fname)}.pdf",
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=1,
            output_page_count=out_pages,
        )

    def compare_pdfs_detailed(
        self,
        file_a_name: str,
        file_a_bytes: bytes,
        file_b_name: str,
        file_b_bytes: bytes,
    ) -> DetailedCompareResult:
        doc_a = _open_pdf_doc(file_a_bytes, file_a_name)
        doc_b = _open_pdf_doc(file_b_bytes, file_b_name)
        try:
            pages_a = doc_a.page_count
            pages_b = doc_b.page_count
            max_pages = max(pages_a, pages_b)
            page_diffs: list[PageDiffSummary] = []
            sim_sum = 0.0
            changed_count = 0

            for idx in range(max_pages):
                txt_a = doc_a[idx].get_text("text") if idx < pages_a else ""
                txt_b = doc_b[idx].get_text("text") if idx < pages_b else ""
                lines_a = [ln.strip() for ln in txt_a.splitlines() if ln.strip()]
                lines_b = [ln.strip() for ln in txt_b.splitlines() if ln.strip()]

                ratio = difflib.SequenceMatcher(None, lines_a, lines_b).ratio()
                sim_pct = round(ratio * 100.0, 1)
                sim_sum += sim_pct

                added: list[str] = []
                removed: list[str] = []
                for d_line in difflib.ndiff(lines_a, lines_b):
                    if d_line.startswith("+ "):
                        added.append(d_line[2:][:180])
                    elif d_line.startswith("- "):
                        removed.append(d_line[2:][:180])

                is_changed = bool(added or removed or idx >= pages_a or idx >= pages_b)
                if is_changed:
                    changed_count += 1
                page_diffs.append(
                    PageDiffSummary(
                        page_number=idx + 1,
                        similarity_percent=sim_pct,
                        added_lines=added[:25],
                        removed_lines=removed[:25],
                        is_changed=is_changed,
                    )
                )

            overall_sim = round(sim_sum / max_pages, 1) if max_pages > 0 else 100.0
        finally:
            doc_a.close()
            doc_b.close()

        # Sinh báo cáo PDF kết quả so sánh thực tế
        report_doc = pymupdf.open()
        try:
            summary_lines = [
                f"<h2>Báo cáo So sánh Tài liệu PDF</h2>",
                f"<p><b>Tệp gốc (A):</b> {html.escape(file_a_name)} ({pages_a} trang)</p>",
                f"<p><b>Tệp đối chiếu (B):</b> {html.escape(file_b_name)} ({pages_b} trang)</p>",
                f"<p><b>Độ tương đồng tổng thể:</b> {overall_sim}% · <b>Số trang có thay đổi:</b> {changed_count}/{max_pages}</p><hr/>",
            ]
            for item in page_diffs:
                status_txt = "Có thay đổi" if item.is_changed else "Giống nhau"
                summary_lines.append(
                    f"<p><b>Trang {item.page_number}</b> ({item.similarity_percent}% - {status_txt})</p>"
                )
                for r in item.removed_lines[:6]:
                    summary_lines.append(f"<div style='color:#B91C1C;'>- {html.escape(r)}</div>")
                for a in item.added_lines[:6]:
                    summary_lines.append(f"<div style='color:#15803D;'>+ {html.escape(a)}</div>")

            # Chia trang báo cáo hợp lý nếu nhiều trang
            blocks_per_page = 18
            for start in range(0, len(summary_lines), blocks_per_page):
                p = report_doc.new_page()
                chunk_html = "".join(summary_lines[start : start + blocks_per_page])
                p.insert_htmlbox(
                    pymupdf.Rect(36, 36, p.rect.width - 36, p.rect.height - 36),
                    f"<div style='font-family:sans-serif;font-size:11px;line-height:1.45;color:#0F172A;'>{chunk_html}</div>",
                )
            report_bytes = report_doc.tobytes(deflate=True, garbage=2)
        finally:
            report_doc.close()

        _verify_pdf_output(report_bytes)
        return DetailedCompareResult(
            total_pages_a=pages_a,
            total_pages_b=pages_b,
            overall_similarity_percent=overall_sim,
            changed_pages_count=changed_count,
            page_diffs=page_diffs,
            report_pdf_bytes=report_bytes,
            report_filename=f"so_sanh_{_base_stem(file_a_name)}_vs_{_base_stem(file_b_name)}.pdf",
        )

    def _compare_pdf_output(self, files: list[tuple[str, bytes]], _: dict[str, Any]) -> ProcessedFileOutput:
        if len(files) < 2:
            raise AppException(
                message="Chức năng So sánh PDF cần chọn đủ 2 tệp PDF.",
                code="COMPARE_REQUIRES_TWO_FILES",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        comp = self.compare_pdfs_detailed(files[0][0], files[0][1], files[1][0], files[1][1])
        return ProcessedFileOutput(
            data=comp.report_pdf_bytes,
            filename=comp.report_filename,
            mime_type="application/pdf",
            extension="pdf",
            input_page_count=comp.total_pages_a + comp.total_pages_b,
            output_page_count=comp.changed_pages_count or 1,
            details={
                "overall_similarity_percent": comp.overall_similarity_percent,
                "changed_pages_count": comp.changed_pages_count,
            },
        )
