from __future__ import annotations

from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.tool import Tool, ToolCategory
from app.schemas.tool import ToolCatalogResponse, ToolCategorySchema, ToolItemSchema
from app.services.runtime_settings_helper import get_effective_max_upload_mb

# Danh mục đầy đủ 48 công cụ PDF VIỆT PRO theo đúng 7 nhóm của đặc tả.
# Chỉ những công cụ đã có endpoint xử lý thực tế ở Backend mới mang status="active".
_CATEGORIES_RAW: list[tuple[str, str, str, list[tuple[int, str, str, str, str, bool, str]]]] = [
    (
        "chuyen-doi",
        "Chuyển đổi",
        "Chuyển đổi qua lại giữa PDF, Word, Excel, PowerPoint, hình ảnh và văn bản.",
        [
            (1, "word-to-pdf", "Word sang PDF", "Chuyển tài liệu DOCX/DOC/ODT/RTF sang PDF chuẩn font tiếng Việt bằng LibreOffice.", "active", True, "/xu-ly-pdf?tool=word-to-pdf"),
            (2, "excel-to-pdf", "Excel sang PDF", "Chuyển bảng tính XLSX/XLS/ODS sang PDF giữ nguyên trang in bằng LibreOffice.", "active", False, "/xu-ly-pdf?tool=excel-to-pdf"),
            (3, "powerpoint-to-pdf", "PowerPoint sang PDF", "Chuyển bài thuyết trình PPTX/PPT sang PDF sắc nét bằng LibreOffice.", "active", False, "/xu-ly-pdf?tool=powerpoint-to-pdf"),
            (4, "pdf-to-word", "PDF sang Word", "Chuyển nội dung PDF sang DOCX có thể chỉnh sửa (tự động OCR nếu là PDF scan).", "active", True, "/xu-ly-pdf?tool=pdf-to-word"),
            (5, "pdf-to-excel", "PDF sang Excel", "Nhận dạng bảng biểu trong PDF (và OCR khi scan) xuất ra file XLSX thực tế.", "active", True, "/xu-ly-pdf?tool=pdf-to-excel"),
            (6, "pdf-to-powerpoint", "PDF sang PowerPoint", "Chuyển từng trang PDF thành slide PPTX (hỗ trợ chế độ ảnh giữ bố cục hoặc trích xuất chữ).", "active", False, "/xu-ly-pdf?tool=pdf-to-powerpoint"),
            (7, "pdf-to-jpg", "PDF sang JPG", "Xuất các trang PDF thành ảnh JPG chất lượng cao (đóng gói ZIP).", "active", True, "/xu-ly-pdf?tool=pdf-to-jpg"),
            (8, "pdf-to-png", "PDF sang PNG", "Xuất trang PDF sang ảnh PNG không nén mất chi tiết (đóng gói ZIP).", "active", False, "/xu-ly-pdf?tool=pdf-to-png"),
            (9, "jpg-to-pdf", "JPG sang PDF", "Gộp một hoặc nhiều ảnh JPG thành tài liệu PDF.", "active", False, "/xu-ly-pdf?tool=jpg-to-pdf"),
            (10, "png-to-pdf", "PNG sang PDF", "Tạo file PDF từ một hoặc nhiều ảnh PNG nhanh chóng.", "active", False, "/xu-ly-pdf?tool=png-to-pdf"),
            (11, "txt-to-pdf", "TXT sang PDF", "Chuyển tệp văn bản thuần TXT sang PDF chuẩn Unicode tiếng Việt.", "active", False, "/xu-ly-pdf?tool=txt-to-pdf"),
            (12, "html-to-pdf", "HTML sang PDF", "Kết xuất trang/tệp HTML sang PDF bằng Chromium kèm lớp bảo vệ chống SSRF.", "active", False, "/xu-ly-pdf?tool=html-to-pdf"),
            (13, "pdf-to-pdfa", "PDF sang PDF/A", "Chuẩn hóa PDF lưu trữ dài hạn theo tiêu chuẩn PDF/A-2b bằng Ghostscript.", "active", False, "/xu-ly-pdf?tool=pdf-to-pdfa"),
            (14, "pdf-to-epub", "PDF sang EPUB", "Chuyển sách PDF sang sách điện tử EPUB chuẩn Unicode tiếng Việt.", "active", False, "/xu-ly-pdf?tool=pdf-to-epub"),
            (15, "epub-to-pdf", "EPUB sang PDF", "Chuyển sách EPUB sang tài liệu PDF nhiều trang chuẩn Unicode.", "active", False, "/xu-ly-pdf?tool=epub-to-pdf"),
        ],
    ),
    (
        "chinh-sua-pdf",
        "Chỉnh sửa PDF",
        "Chèn văn bản, ảnh, ghi chú, tô sáng, sắp xếp và chỉnh sửa bố cục trang PDF.",
        [
            (16, "add-text-pdf", "Thêm văn bản", "Chèn chữ tiếng Việt có dấu vào trang PDF chỉ định.", "active", True, "/xu-ly-pdf?tool=add-text-pdf"),
            (17, "add-image-pdf", "Thêm hình ảnh", "Chèn ảnh JPG/PNG vào trang tài liệu PDF.", "active", False, "/xu-ly-pdf?tool=add-image-pdf"),
            (18, "annotate-pdf", "Ghi chú", "Thêm chú thích và nhận xét trực tiếp trên trang PDF.", "active", False, "/xu-ly-pdf?tool=annotate-pdf"),
            (19, "highlight-pdf", "Tô sáng", "Tìm và tô sáng từ khóa quan trọng trong tài liệu PDF.", "active", False, "/xu-ly-pdf?tool=highlight-pdf"),
            (20, "rotate-page-pdf", "Xoay trang", "Xoay các trang PDF chỉ định theo góc 90°, 180°, 270°.", "active", False, "/xu-ly-pdf?tool=rotate-page-pdf"),
            (21, "delete-page-pdf", "Xóa trang", "Loại bỏ các trang thừa khỏi file PDF.", "active", False, "/xu-ly-pdf?tool=delete-page-pdf"),
            (22, "reorder-page-pdf", "Sắp xếp trang", "Đổi thứ tự các trang trong PDF theo danh sách chỉ định.", "active", False, "/xu-ly-pdf?tool=reorder-page-pdf"),
            (23, "page-numbers-pdf", "Đánh số trang", "Tự động chèn số trang vào đầu hoặc chân trang PDF.", "active", False, "/xu-ly-pdf?tool=page-numbers-pdf"),
            (24, "crop-page-pdf", "Cắt trang", "Cắt lề trắng xung quanh các trang PDF theo kích thước điểm.", "active", False, "/xu-ly-pdf?tool=crop-page-pdf"),
        ],
    ),
    (
        "ghep-va-tach",
        "Ghép và tách",
        "Gộp nhiều file PDF hoặc chia nhỏ tài liệu theo trang.",
        [
            (25, "merge-pdf", "Ghép PDF", "Kết hợp nhiều file PDF thành một tài liệu duy nhất.", "active", True, "/xu-ly-pdf?tool=merge-pdf"),
            (26, "split-each-page", "Tách theo từng trang", "Tách mỗi trang PDF thành một file riêng biệt (tải ZIP).", "active", True, "/tach-pdf"),
            (27, "split-page-range", "Tách theo khoảng trang", "Tách PDF theo các khoảng trang tùy chọn (ví dụ 1-3, 5).", "active", False, "/tach-pdf"),
            (28, "extract-pages", "Trích xuất trang", "Lấy các trang cần thiết tạo thành PDF mới.", "active", False, "/xu-ly-pdf?tool=extract-pages"),
            (29, "split-multi-files", "Chia thành nhiều file", "Chia tự động PDF lớn thành nhiều phần có số trang bằng nhau.", "active", False, "/tach-pdf"),
            (30, "batch-reorder-pages", "Sắp xếp trang hàng loạt", "Sắp xếp lại cấu trúc thứ tự trang cho PDF.", "active", False, "/xu-ly-pdf?tool=batch-reorder-pages"),
            (31, "batch-rotate-pages", "Xoay nhiều trang", "Xoay đồng loạt nhiều trang hoặc toàn bộ PDF.", "active", False, "/xu-ly-pdf?tool=batch-rotate-pages"),
        ],
    ),
    (
        "nen-pdf",
        "Nén",
        "Giảm dung lượng PDF nhưng vẫn đảm bảo độ sắc nét văn bản và hình ảnh.",
        [
            (32, "compress-light", "Nén nhẹ", "Giảm dung lượng nhẹ bằng nén luồng dữ liệu, giữ nguyên ảnh gốc.", "active", False, "/xu-ly-pdf?tool=compress-light"),
            (33, "compress-medium", "Nén trung bình", "Cân bằng tối ưu giữa dung lượng và độ nét.", "active", True, "/xu-ly-pdf?tool=compress-medium"),
            (34, "compress-strong", "Nén mạnh", "Giảm dung lượng tối đa để gửi email hoặc nộp hồ sơ.", "active", False, "/xu-ly-pdf?tool=compress-strong"),
            (35, "compress-images-pdf", "Giảm dung lượng ảnh", "Tối ưu độ phân giải hình ảnh nhúng bên trong PDF.", "active", False, "/xu-ly-pdf?tool=compress-images-pdf"),
            (36, "optimize-pdf", "Tối ưu PDF", "Loại bỏ dữ liệu dư thừa, tối ưu cấu trúc PDF.", "active", False, "/xu-ly-pdf?tool=optimize-pdf"),
        ],
    ),
    (
        "bao-mat",
        "Bảo mật",
        "Bảo vệ tài liệu bằng mật khẩu, che dữ liệu nhạy cảm thực sự và đóng dấu.",
        [
            (37, "protect-pdf", "Đặt mật khẩu PDF", "Mã hóa tài liệu PDF bằng chuẩn AES-256.", "active", False, "/xu-ly-pdf?tool=protect-pdf"),
            (38, "unlock-pdf", "Mở khóa PDF", "Gỡ mật khẩu bảo vệ khi người dùng cung cấp đúng mật khẩu.", "active", False, "/xu-ly-pdf?tool=unlock-pdf"),
            (39, "redact-pdf", "Che nội dung nhạy cảm", "Xóa vĩnh viễn từ khóa/dữ liệu nhạy cảm khỏi cấu trúc PDF.", "active", False, "/xu-ly-pdf?tool=redact-pdf"),
            (40, "watermark-pdf", "Watermark", "Đóng dấu bản quyền chữ mờ lên các trang PDF.", "active", False, "/xu-ly-pdf?tool=watermark-pdf"),
            (41, "flatten-pdf", "Làm phẳng PDF", "Hợp nhất form và chú thích vào nội dung tĩnh PDF.", "active", False, "/xu-ly-pdf?tool=flatten-pdf"),
        ],
    ),
    (
        "ocr",
        "OCR",
        "Nhận dạng ký tự quang học tiếng Việt có dấu chính xác cao.",
        [
            (42, "ocr-scanned-pdf", "OCR PDF scan", "Nhận dạng văn bản tiếng Việt có dấu từ file PDF scan (vie+eng).", "active", True, "/xu-ly-pdf?tool=ocr-scanned-pdf"),
            (43, "ocr-image", "OCR ảnh", "Trích xuất văn bản tiếng Việt có dấu từ ảnh JPG/PNG.", "active", False, "/xu-ly-pdf?tool=ocr-image"),
            (44, "ocr-to-word", "OCR sang Word", "Nhận dạng PDF scan/ảnh và xuất sang file DOCX giữ số trang.", "active", False, "/xu-ly-pdf?tool=ocr-to-word"),
            (45, "ocr-searchable-pdf", "Tạo PDF có thể tìm kiếm", "Bổ sung lớp văn bản tiếng Việt tìm kiếm được cho PDF scan.", "active", False, "/xu-ly-pdf?tool=ocr-searchable-pdf"),
        ],
    ),
    (
        "ai-pdf",
        "AI PDF",
        "Trợ lý Gemini AI đọc hiểu đa phương thức, tóm tắt, hỏi đáp dẫn trang và dịch thuật.",
        [
            (46, "ai-summarize-pdf", "Tóm tắt PDF", "Tóm tắt tài liệu PDF dài bằng Gemini AI kèm dẫn nguồn trang.", "active", True, "/ai-pdf?mode=summary"),
            (47, "ai-qa-pdf", "Hỏi đáp PDF", "Đặt câu hỏi trực tiếp trên nội dung PDF và nhận trích dẫn trang chính xác.", "active", True, "/ai-pdf?mode=qa"),
            (48, "ai-translate-pdf", "Dịch PDF", "Dịch nội dung tài liệu PDF Anh – Việt và Việt – Anh giữ ngữ cảnh.", "active", False, "/ai-pdf?mode=translate_en_vi"),
        ],
    ),
    (
        "chinh-sua-anh",
        "Chỉnh sửa ảnh",
        "Image Studio xử lý ảnh AI và làm đậm chữ ký điện tử trực tiếp trên trình duyệt.",
        [
            (49, "image-sharpen", "Làm nét ảnh", "Khử mờ, tăng độ rõ nét viền và khôi phục chi tiết ảnh tài liệu/chân dung.", "active", True, "/lam-net-anh"),
            (50, "image-remove-bg", "Xóa nền ảnh", "Tự động nhận diện chủ thể và tách nền sạch bằng AI ngay trên trình duyệt.", "active", True, "/xoa-nen-anh"),
            (51, "signature-bold", "Làm đậm chữ ký", "Lọc sạch nền giấy xám, làm đậm nét mực và xuất PNG chữ ký trong suốt.", "active", True, "/lam-dam-chu-ky"),
        ],
    ),
]


class ToolCatalogService:
    """Cung cấp danh mục 48 công cụ PDF VIỆT PRO theo 7 nhóm chuẩn hóa."""

    def sync_to_db(self, db: Session) -> list[Tool]:
        """Đồng bộ đầy đủ 48 công cụ vào bảng tools (chỉ nâng 'planned' -> 'active', giữ cấu hình admin)."""
        existing_cats = {
            c.slug: c for c in db.scalars(select(ToolCategory)).all()
        }
        existing_tools = {t.slug: t for t in db.scalars(select(Tool)).all()}
        changed = False

        default_max_mb = get_effective_max_upload_mb(db)
        for sort_idx, (cat_slug, cat_name, cat_desc, items) in enumerate(_CATEGORIES_RAW, start=1):
            cat = existing_cats.get(cat_slug)
            if cat is None:
                cat = ToolCategory(
                    slug=cat_slug,
                    name=cat_name,
                    description=cat_desc,
                    sort_order=sort_idx,
                )
                db.add(cat)
                db.flush()
                existing_cats[cat_slug] = cat
                changed = True

            for num, slug, name, desc, status_val, is_popular, _ in items:
                tool = existing_tools.get(slug)
                if tool is None:
                    tool = Tool(
                        category_id=cat.id,
                        tool_number=num,
                        slug=slug,
                        name=name,
                        description=desc,
                        status=status_val,
                        is_guest_allowed=True,
                        max_file_size_mb=default_max_mb,
                        is_popular=is_popular,
                    )
                    db.add(tool)
                    existing_tools[slug] = tool
                    changed = True
                elif tool.status == "planned" and status_val == "active":
                    tool.status = "active"
                    tool.description = desc
                    changed = True

        if changed:
            db.commit()
        return sorted(existing_tools.values(), key=lambda t: t.tool_number)

    def get_catalog(self, db: Optional[Session] = None) -> ToolCatalogResponse:
        db_tools_map: dict[str, Tool] = {}
        if db is not None:
            for t in db.scalars(select(Tool)).all():
                db_tools_map[t.slug] = t

        categories: list[ToolCategorySchema] = []
        total_tools = 0
        active_tools = 0

        effective_max_mb = (
            get_effective_max_upload_mb(db)
            if db is not None
            else get_effective_max_upload_mb.__globals__["get_settings"]().max_upload_size_mb
        )
        for cat_slug, cat_name, cat_desc, items in _CATEGORIES_RAW:
            tool_items: list[ToolItemSchema] = []
            for num, slug, name, desc, status_val, is_popular, href in items:
                db_tool = db_tools_map.get(slug)
                eff_name = db_tool.name if db_tool else name
                eff_desc = db_tool.description if db_tool else desc
                eff_status = db_tool.status if db_tool else status_val
                eff_popular = db_tool.is_popular if db_tool else is_popular
                eff_guest = db_tool.is_guest_allowed if db_tool else True
                eff_tool_max_mb = (
                    min(effective_max_mb, int(db_tool.max_file_size_mb or effective_max_mb))
                    if db_tool
                    else effective_max_mb
                )
                total_tools += 1
                if eff_status == "active":
                    active_tools += 1
                tool_items.append(
                    ToolItemSchema(
                        tool_number=num,
                        slug=slug,
                        name=eff_name,
                        description=eff_desc,
                        category_slug=cat_slug,
                        category_name=cat_name,
                        status=eff_status,  # type: ignore[arg-type]
                        is_popular=eff_popular,
                        is_guest_allowed=eff_guest,
                        max_file_size_mb=eff_tool_max_mb,
                        href=href,
                    )
                )
            categories.append(
                ToolCategorySchema(
                    slug=cat_slug,
                    name=cat_name,
                    description=cat_desc,
                    tool_count=len(tool_items),
                    tools=tool_items,
                )
            )

        return ToolCatalogResponse(
            total_tools=total_tools,
            active_tools=active_tools,
            max_upload_size_mb=effective_max_mb,
            categories=categories,
        )
