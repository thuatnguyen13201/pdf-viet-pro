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
from app.schemas.pdf import HistoryItemResponse, PdfProcessResultResponse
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
