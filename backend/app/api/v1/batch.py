from __future__ import annotations

import json
import uuid
from typing import Any, Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, Header, Request, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from app.api.v1.deps import (
    get_optional_current_user,
    get_optional_guest_session,
    get_user_repo,
)
from app.api.v1.pdf import get_storage
from app.core.database import get_db
from app.core.exceptions import AppException
from app.core.rate_limit import enforce_rate_limit
from app.models.user import GuestSession, User
from app.repositories.user_repo import UserRepository
from app.schemas.batch import (
    BatchDetailResponse,
    BatchProgressResponse,
    BatchResultFileResponse,
    BatchSummaryResponse,
)
from app.schemas.common import ApiResponse
from app.services.batch_service import BatchService
from app.services.storage_service import ObjectStorageBackend

router = APIRouter(prefix="/batch", tags=["Xử lý hàng loạt (Batch)"])


def get_batch_service(
    db: Session = Depends(get_db),
    user_repo: UserRepository = Depends(get_user_repo),
    storage: ObjectStorageBackend = Depends(get_storage),
) -> BatchService:
    return BatchService(db=db, user_repo=user_repo, storage=storage)


@router.post(
    "",
    response_model=ApiResponse[BatchDetailResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Tạo batch xử lý nhiều tệp và tải tệp lên hàng đợi",
)
async def create_batch(
    request: Request,
    tool_slug: str = Form(..., description="Slug công cụ PDF/OCR cần chạy trên từng tệp"),
    files: list[UploadFile] = File(..., description="Danh sách tệp đầu vào"),
    options_json: str = Form("{}", description="Tùy chọn JSON cho công cụ"),
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: BatchService = Depends(get_batch_service),
) -> ApiResponse[BatchDetailResponse]:
    actor_key = (
        str(current_user.id)
        if current_user
        else (str(guest_session.id) if guest_session else None)
    )
    enforce_rate_limit(request, bucket="batch", actor_key=actor_key)

    try:
        options: dict[str, Any] = json.loads(options_json) if options_json.strip() else {}
        if not isinstance(options, dict):
            raise ValueError("options_json phải là JSON object")
    except Exception as exc:
        raise AppException(
            message="Tham số tùy chọn (options_json) không hợp lệ.",
            code="INVALID_OPTIONS_JSON",
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc

    loaded: list[tuple[str, str, bytes]] = []
    for f in files:
        raw = await f.read()
        loaded.append((f.filename or "tai-lieu.pdf", f.content_type or "application/pdf", raw))

    data = await run_in_threadpool(
        service.create_batch,
        tool_slug=tool_slug,
        uploaded_files=loaded,
        options=options,
        user=current_user,
        guest_session=guest_session,
        idempotency_key=idempotency_key,
    )
    return ApiResponse(success=True, data=data)


@router.post(
    "/{batch_id}/start",
    response_model=ApiResponse[BatchDetailResponse],
    summary="Bắt đầu đẩy các task độc lập của batch vào Celery/Redis",
)
async def start_batch(
    request: Request,
    batch_id: uuid.UUID,
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: BatchService = Depends(get_batch_service),
) -> ApiResponse[BatchDetailResponse]:
    actor_key = (
        str(current_user.id)
        if current_user
        else (str(guest_session.id) if guest_session else None)
    )
    enforce_rate_limit(request, bucket="batch", actor_key=actor_key)
    data = await run_in_threadpool(
        service.start_batch,
        batch_id=batch_id,
        user=current_user,
        guest_session=guest_session,
    )
    return ApiResponse(success=True, data=data)


@router.get(
    "",
    response_model=ApiResponse[list[BatchSummaryResponse]],
    summary="Danh sách batch của người dùng hoặc phiên khách hiện tại",
)
def list_batches(
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: BatchService = Depends(get_batch_service),
) -> ApiResponse[list[BatchSummaryResponse]]:
    items = service.list_batches(user=current_user, guest_session=guest_session)
    return ApiResponse(success=True, data=items)


@router.get(
    "/{batch_id}",
    response_model=ApiResponse[BatchDetailResponse],
    summary="Chi tiết batch và trạng thái từng tệp",
)
def get_batch_detail(
    batch_id: uuid.UUID,
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: BatchService = Depends(get_batch_service),
) -> ApiResponse[BatchDetailResponse]:
    data = service.get_batch_detail(
        batch_id=batch_id, user=current_user, guest_session=guest_session
    )
    return ApiResponse(success=True, data=data)


@router.get(
    "/{batch_id}/progress",
    response_model=ApiResponse[BatchProgressResponse],
    summary="Theo dõi tiến độ thực tế của batch từ Celery/DB",
)
def get_batch_progress(
    batch_id: uuid.UUID,
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: BatchService = Depends(get_batch_service),
) -> ApiResponse[BatchProgressResponse]:
    data = service.get_batch_progress(
        batch_id=batch_id, user=current_user, guest_session=guest_session
    )
    return ApiResponse(success=True, data=data)


@router.post(
    "/{batch_id}/cancel",
    response_model=ApiResponse[BatchDetailResponse],
    summary="Hủy toàn bộ tác vụ đang chờ hoặc đang chạy trong batch",
)
def cancel_batch(
    batch_id: uuid.UUID,
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: BatchService = Depends(get_batch_service),
) -> ApiResponse[BatchDetailResponse]:
    data = service.cancel_batch(
        batch_id=batch_id, user=current_user, guest_session=guest_session
    )
    return ApiResponse(success=True, data=data)


@router.post(
    "/{batch_id}/retry",
    response_model=ApiResponse[BatchDetailResponse],
    summary="Thử lại các tệp thất bại còn hạn mức retry trong batch",
)
def retry_batch(
    batch_id: uuid.UUID,
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: BatchService = Depends(get_batch_service),
) -> ApiResponse[BatchDetailResponse]:
    data = service.retry_failed_items(
        batch_id=batch_id, user=current_user, guest_session=guest_session
    )
    return ApiResponse(success=True, data=data)


@router.get(
    "/{batch_id}/results",
    response_model=ApiResponse[list[BatchResultFileResponse]],
    summary="Danh sách tệp kết quả đã hoàn tất kèm link tải có chữ ký",
)
def get_batch_results(
    batch_id: uuid.UUID,
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: BatchService = Depends(get_batch_service),
) -> ApiResponse[list[BatchResultFileResponse]]:
    data = service.get_batch_results(
        batch_id=batch_id, user=current_user, guest_session=guest_session
    )
    return ApiResponse(success=True, data=data)


@router.get(
    "/{batch_id}/download",
    summary="Tải toàn bộ kết quả hoàn tất của batch dưới dạng gói ZIP",
)
def download_batch_zip(
    request: Request,
    batch_id: uuid.UUID,
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: BatchService = Depends(get_batch_service),
) -> Response:
    enforce_rate_limit(request, bucket="download")
    zip_bytes, filename = service.build_results_zip(
        batch_id=batch_id, user=current_user, guest_session=guest_session
    )
    encoded = quote(filename)
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": f"attachment; filename=\"batch_results.zip\"; filename*=UTF-8''{encoded}",
            "Cache-Control": "no-store",
        },
    )


@router.delete(
    "/{batch_id}",
    response_model=ApiResponse[dict[str, str]],
    summary="Xóa batch và dọn dẹp tệp nguồn/kết quả liên quan",
)
def delete_batch(
    batch_id: uuid.UUID,
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: BatchService = Depends(get_batch_service),
) -> ApiResponse[dict[str, str]]:
    service.delete_batch(
        batch_id=batch_id, user=current_user, guest_session=guest_session
    )
    return ApiResponse(
        success=True,
        data={"message": "Đã xóa batch và dọn dẹp dữ liệu liên quan."},
    )
