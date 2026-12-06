from __future__ import annotations

import json
import uuid
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from app.api.v1.deps import (
    get_optional_current_user,
    get_optional_guest_session,
    get_user_repo,
)
from app.core.database import get_db
from app.core.exceptions import AppException
from app.core.rate_limit import enforce_rate_limit, rate_limit_dependency
from app.models.user import GuestSession, User
from app.repositories.user_repo import UserRepository
from app.schemas.common import ApiResponse
from app.schemas.pdf import (
    HistoryItemResponse,
    PdfCompareResultResponse,
    PdfPreviewInfoResponse,
    PdfProcessResultResponse,
    PdfSplitResultResponse,
)
from app.services.pdf_tool_service import PdfToolService
from app.services.storage_service import ObjectStorageBackend, get_storage_backend

router = APIRouter(tags=["Xử lý PDF & Tệp"])


def get_storage() -> ObjectStorageBackend:
    return get_storage_backend()


def get_pdf_tool_service(
    db: Session = Depends(get_db),
    user_repo: UserRepository = Depends(get_user_repo),
    storage: ObjectStorageBackend = Depends(get_storage),
) -> PdfToolService:
    return PdfToolService(db=db, user_repo=user_repo, storage=storage)


@router.post(
    "/pdf/preview-info",
    response_model=ApiResponse[PdfPreviewInfoResponse],
    summary="Phân tích PDF, kiểm tra bảo mật và tạo phiên xem trước trang",
)
async def inspect_pdf_for_preview(
    request: Request,
    file: UploadFile = File(..., description="Tệp PDF cần xem trước & tách"),
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: PdfToolService = Depends(get_pdf_tool_service),
) -> ApiResponse[PdfPreviewInfoResponse]:
    actor_key = str(current_user.id) if current_user else (str(guest_session.id) if guest_session else None)
    enforce_rate_limit(request, bucket="upload", actor_key=actor_key)
    raw = await file.read()
    info = await run_in_threadpool(
        service.inspect_and_store_pdf,
        filename=file.filename or "tai-lieu.pdf",
        mime_type=file.content_type,
        raw_bytes=raw,
        user=current_user,
        guest_session=guest_session,
    )
    return ApiResponse(success=True, data=info)


@router.get(
    "/pdf/preview/{file_id}/page/{page_number}",
    summary="Render ảnh xem trước từng trang PDF bằng PyMuPDF",
)
def preview_pdf_page(
    file_id: uuid.UUID,
    page_number: int,
    token: Optional[str] = Query(default=None),
    dpi: int = Query(default=84, ge=48, le=144),
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: PdfToolService = Depends(get_pdf_tool_service),
) -> Response:
    png_bytes = service.render_pdf_page_preview(
        file_id=file_id,
        page_number=page_number,
        token=token,
        user=current_user,
        guest_session=guest_session,
        dpi=dpi,
    )
    return Response(
        content=png_bytes,
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=300"},
    )


@router.post(
    "/pdf/split",
    response_model=ApiResponse[PdfSplitResultResponse],
    summary="Tách PDF chuyên sâu (khoảng trang, từng trang, tùy chỉnh, nhóm trang) trả về file lẻ & ZIP",
)
async def split_pdf_endpoint(
    request: Request,
    mode: str = Form("ranges", description="ranges | each_page | custom | fixed_group"),
    ranges_json: str = Form("[]", description="JSON array [{from_page, to_page}]"),
    exclude_pages: str = Form("", description="Danh sách trang bỏ qua khi tách từng trang"),
    custom_range: str = Form("", description="Khoảng trang tùy chỉnh, vd: 1-3, 5"),
    pages_per_file: int = Form(5, description="Số trang mỗi tệp trong chế độ fixed_group"),
    output_prefix: str = Form("", description="Tiền tố đặt tên tệp đầu ra"),
    compress: bool = Form(True, description="Bật tối ưu dung lượng PDF đầu ra"),
    file_id: Optional[str] = Form(default=None, description="ID tệp đã tải lên ở bước preview-info"),
    preview_token: Optional[str] = Form(default=None),
    file: Optional[UploadFile] = File(default=None, description="Hoặc tải tệp PDF trực tiếp"),
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: PdfToolService = Depends(get_pdf_tool_service),
) -> ApiResponse[PdfSplitResultResponse]:
    actor_key = str(current_user.id) if current_user else (str(guest_session.id) if guest_session else None)
    enforce_rate_limit(request, bucket="upload", actor_key=actor_key)

    parsed_file_id: Optional[uuid.UUID] = None
    if file_id and file_id.strip():
        try:
            parsed_file_id = uuid.UUID(file_id.strip())
        except ValueError as exc:
            raise AppException(
                message="Mã file_id không hợp lệ.",
                code="INVALID_FILE_ID",
                status_code=status.HTTP_400_BAD_REQUEST,
            ) from exc

    try:
        parsed_ranges = json.loads(ranges_json) if ranges_json.strip() else []
        if not isinstance(parsed_ranges, list):
            raise ValueError("ranges_json phải là mảng")
    except Exception as exc:
        raise AppException(
            message="Tham số khoảng trang (ranges_json) không hợp lệ.",
            code="INVALID_RANGES_JSON",
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc

    uploaded_tuple: Optional[tuple[str, str | None, bytes]] = None
    if file is not None:
        raw = await file.read()
        uploaded_tuple = (file.filename or "tai-lieu.pdf", file.content_type, raw)

    res = await run_in_threadpool(
        service.split_pdf_advanced,
        mode=mode,
        ranges=parsed_ranges,
        exclude_pages=exclude_pages,
        custom_range=custom_range,
        pages_per_file=pages_per_file,
        output_prefix=output_prefix or None,
        compress=compress,
        file_id=parsed_file_id,
        preview_token=preview_token,
        uploaded_file=uploaded_tuple,
        user=current_user,
        guest_session=guest_session,
    )
    return ApiResponse(success=True, message=res.message, data=res)


@router.post(
    "/pdf/compare",
    response_model=ApiResponse[PdfCompareResultResponse],
    summary="So sánh nội dung từng trang giữa hai tài liệu PDF và xuất báo cáo",
)
async def compare_pdfs_endpoint(
    request: Request,
    file_a: UploadFile = File(..., description="Tài liệu PDF gốc (A)"),
    file_b: UploadFile = File(..., description="Tài liệu PDF cần đối chiếu (B)"),
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: PdfToolService = Depends(get_pdf_tool_service),
) -> ApiResponse[PdfCompareResultResponse]:
    actor_key = str(current_user.id) if current_user else (str(guest_session.id) if guest_session else None)
    enforce_rate_limit(request, bucket="upload", actor_key=actor_key)
    raw_a = await file_a.read()
    raw_b = await file_b.read()
    res = await run_in_threadpool(
        service.compare_pdfs_advanced,
        file_a=(file_a.filename or "tai-lieu-a.pdf", file_a.content_type, raw_a),
        file_b=(file_b.filename or "tai-lieu-b.pdf", file_b.content_type, raw_b),
        user=current_user,
        guest_session=guest_session,
    )
    return ApiResponse(success=True, message=res.message, data=res)


@router.post(
    "/pdf/process",
    response_model=ApiResponse[PdfProcessResultResponse],
    summary="Xử lý công cụ PDF thực tế và trả về URL tải xuống có chữ ký",
)
async def process_pdf_tool(
    request: Request,
    tool_slug: str = Form(..., description="Slug công cụ (ví dụ: merge-pdf, compress-medium, protect-pdf)"),
    files: list[UploadFile] = File(..., description="Một hoặc nhiều tệp đầu vào"),
    options_json: str = Form("{}", description="Tùy chọn xử lý dạng JSON"),
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: PdfToolService = Depends(get_pdf_tool_service),
) -> ApiResponse[PdfProcessResultResponse]:
    actor_key = str(current_user.id) if current_user else (str(guest_session.id) if guest_session else None)
    enforce_rate_limit(
        request,
        bucket="ocr" if tool_slug.startswith("ocr-") else "upload",
        actor_key=actor_key,
    )
    try:
        options: dict[str, Any] = json.loads(options_json) if options_json.strip() else {}
        if not isinstance(options, dict):
            raise ValueError("options_json phải là JSON object")
    except Exception as exc:
        raise AppException(
            message="Tham số tùy chọn (options_json) không đúng định dạng JSON.",
            code="INVALID_OPTIONS_JSON",
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc

    loaded_files: list[tuple[str, str | None, bytes]] = []
    for f in files:
        raw = await f.read()
        loaded_files.append((f.filename or "tai-lieu.pdf", f.content_type, raw))

    result = await run_in_threadpool(
        service.process_tool,
        tool_slug=tool_slug,
        uploaded_files=loaded_files,
        options=options,
        user=current_user,
        guest_session=guest_session,
    )
    return ApiResponse(success=True, message=result.message, data=result)


@router.get(
    "/files/{file_id}/download",
    dependencies=[Depends(rate_limit_dependency("download"))],
    summary="Tải xuống tệp kết quả đã xử lý (kiểm tra quyền & chữ ký thời hạn ngắn)",
)
def download_processed_file(
    file_id: uuid.UUID,
    token: Optional[str] = Query(default=None),
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: PdfToolService = Depends(get_pdf_tool_service),
) -> Response:
    data, mime_type, disposition = service.get_download_payload(
        file_id=file_id,
        token=token,
        user=current_user,
        guest_session=guest_session,
    )
    return Response(
        content=data,
        media_type=mime_type,
        headers={
            "Content-Disposition": disposition,
            "Cache-Control": "no-store",
        },
    )


@router.get(
    "/history",
    response_model=ApiResponse[list[HistoryItemResponse]],
    summary="Xem lịch sử xử lý của thành viên hoặc phiên khách hiện tại",
)
def get_processing_history(
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: PdfToolService = Depends(get_pdf_tool_service),
) -> ApiResponse[list[HistoryItemResponse]]:
    items = service.list_history(user=current_user, guest_session=guest_session)
    return ApiResponse(success=True, data=items)
