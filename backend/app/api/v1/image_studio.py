from __future__ import annotations

import hashlib
import io
import json
import uuid
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.v1.deps import (
    get_optional_current_user,
    get_optional_guest_session,
    get_user_repo,
    require_current_user,
)
from app.api.v1.pdf import get_storage
from app.core.config import get_settings
from app.core.database import get_db
from app.core.exceptions import AppException
from app.core.security import utc_now
from app.models.file import StoredFile
from app.models.processing import ProcessingJob, ProcessingResult, UserHistory
from app.models.user import GuestSession, User, UserSignature
from app.repositories.user_repo import UserRepository
from app.schemas.common import ApiResponse
from app.services.antivirus_service import AntivirusService
from app.services.pdf_tool_service import PdfToolService
from app.services.runtime_settings_helper import get_effective_max_upload_mb
from app.services.storage_service import ObjectStorageBackend, create_download_token

router = APIRouter(tags=["Image Studio & Kho chữ ký"])

_ALLOWED_STUDIO_SLUGS = {"image-sharpen", "image-remove-bg", "signature-bold"}


class ImageHistoryRecordResponse(BaseModel):
    history_id: uuid.UUID
    job_id: uuid.UUID
    output_file_id: Optional[uuid.UUID] = None
    output_filename: Optional[str] = None
    download_url: Optional[str] = None


class SignatureItemResponse(BaseModel):
    id: uuid.UUID
    name: str
    width: int
    height: int
    file_id: uuid.UUID
    image_url: str
    created_at: datetime


@router.post(
    "/image-studio/history",
    response_model=ApiResponse[ImageHistoryRecordResponse],
    summary="Ghi nhận lịch sử xử lý Image Studio (tùy chọn lưu ảnh đầu ra vào Object Storage)",
)
async def record_image_studio_history(
    tool_slug: str = Form(...),
    action_summary: str = Form(...),
    metadata_json: str = Form("{}"),
    output_image: Optional[UploadFile] = File(default=None),
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    db: Session = Depends(get_db),
    user_repo: UserRepository = Depends(get_user_repo),
    storage: ObjectStorageBackend = Depends(get_storage),
) -> ApiResponse[ImageHistoryRecordResponse]:
    if tool_slug not in _ALLOWED_STUDIO_SLUGS:
        raise AppException(
            message=f"Công cụ Image Studio '{tool_slug}' không hợp lệ.",
            code="INVALID_IMAGE_TOOL",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    service = PdfToolService(db=db, user_repo=user_repo, storage=storage)
    tool = service._ensure_tool_record(tool_slug)
    if tool.status != "active":
        raise AppException(
            message=f"Công cụ '{tool.name}' hiện đang tạm bảo trì hoặc chưa kích hoạt.",
            code="TOOL_NOT_ACTIVE",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    if current_user is None and not tool.is_guest_allowed:
        raise AppException(
            message=f"Công cụ '{tool.name}' chỉ dành cho Thành viên đã đăng nhập.",
            code="TOOL_REQUIRES_MEMBER",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    try:
        meta = json.loads(metadata_json) if metadata_json.strip() else {}
        if not isinstance(meta, dict):
            meta = {}
    except Exception:
        meta = {}

    now = utc_now()
    stored_out: Optional[StoredFile] = None
    download_url: Optional[str] = None
    settings = get_settings()

    if output_image is not None:
        raw_bytes = await output_image.read()
        if raw_bytes:
            effective_max_mb = min(
                get_effective_max_upload_mb(db),
                int(tool.max_file_size_mb or get_effective_max_upload_mb(db)),
            )
            if len(raw_bytes) > effective_max_mb * 1024 * 1024:
                raise AppException(
                    message=f"Ảnh đầu ra vượt quá giới hạn {effective_max_mb} MB.",
                    code="FILE_TOO_LARGE",
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                )
            safe_name = service._sanitize_filename(output_image.filename or f"{tool_slug}.png")
            AntivirusService().scan_bytes(raw_bytes, safe_name)
            ext = safe_name.rsplit(".", 1)[-1].lower() if "." in safe_name else "png"
            mime = output_image.content_type or ("image/jpeg" if ext in {"jpg", "jpeg"} else "image/png")
            stored_out = service._save_stored_file(
                filename=safe_name,
                raw_bytes=raw_bytes,
                mime_type=mime,
                extension=ext,
                storage_prefix="outputs",
                page_count=1,
                user=current_user,
                guest_session=guest_session,
            )
            tok = create_download_token(str(stored_out.id))
            download_url = f"{settings.api_v1_prefix}/files/{stored_out.id}/download?token={tok}"

    job = ProcessingJob(
        owner_user_id=current_user.id if current_user else None,
        guest_session_id=guest_session.id if guest_session else None,
        tool_id=tool.id,
        source_file_id=stored_out.id if stored_out else None,
        status="Completed",
        progress_percent=100,
        options_json=meta,
        started_at=now,
        completed_at=now,
    )
    db.add(job)
    db.flush()

    if stored_out is not None:
        db.add(
            ProcessingResult(
                job_id=job.id,
                output_file_id=stored_out.id,
                input_size_bytes=stored_out.size_bytes,
                output_size_bytes=stored_out.size_bytes,
                metadata_json=meta,
            )
        )

    history_row = UserHistory(
        user_id=current_user.id if current_user else None,
        guest_session_id=guest_session.id if guest_session else None,
        job_id=job.id,
        tool_slug=tool.slug,
        action_summary=action_summary[:250],
        status="Completed",
    )
    db.add(history_row)
    db.commit()

    return ApiResponse(
        success=True,
        data=ImageHistoryRecordResponse(
            history_id=history_row.id,
            job_id=job.id,
            output_file_id=stored_out.id if stored_out else None,
            output_filename=stored_out.original_filename if stored_out else None,
            download_url=download_url,
        ),
    )


@router.get(
    "/signatures",
    response_model=ApiResponse[list[SignatureItemResponse]],
    summary="Lấy danh sách chữ ký trong suốt đã lưu của người dùng",
)
def list_user_signatures(
    current_user: User = Depends(require_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[list[SignatureItemResponse]]:
    settings = get_settings()
    rows = list(
        db.scalars(
            select(UserSignature)
            .where(UserSignature.user_id == current_user.id, UserSignature.deleted_at.is_(None))
            .order_by(desc(UserSignature.created_at))
        )
    )
    items: list[SignatureItemResponse] = []
    for row in rows:
        tok = create_download_token(str(row.stored_file_id))
        items.append(
            SignatureItemResponse(
                id=row.id,
                name=row.name,
                width=row.width,
                height=row.height,
                file_id=row.stored_file_id,
                image_url=f"{settings.api_v1_prefix}/files/{row.stored_file_id}/download?token={tok}",
                created_at=row.created_at,
            )
        )
    return ApiResponse(success=True, data=items)


@router.post(
    "/signatures",
    response_model=ApiResponse[SignatureItemResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Lưu chữ ký PNG trong suốt vào kho Chữ ký của tôi",
)
async def save_user_signature(
    name: str = Form("Chữ ký của tôi"),
    file: UploadFile = File(...),
    current_user: User = Depends(require_current_user),
    db: Session = Depends(get_db),
    storage: ObjectStorageBackend = Depends(get_storage),
) -> ApiResponse[SignatureItemResponse]:
    raw = await file.read()
    if not raw:
        raise AppException(
            message="Tệp chữ ký bị rỗng.",
            code="EMPTY_FILE",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    max_mb = get_effective_max_upload_mb(db)
    if len(raw) > min(max_mb, 15) * 1024 * 1024:
        raise AppException(
            message="Ảnh chữ ký vượt quá kích thước cho phép.",
            code="FILE_TOO_LARGE",
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )
    try:
        with Image.open(io.BytesIO(raw)) as img:
            img.verify()
        with Image.open(io.BytesIO(raw)) as img_dim:
            width, height = img_dim.size
            fmt = (img_dim.format or "PNG").upper()
    except (UnidentifiedImageError, Exception) as exc:
        raise AppException(
            message="Tệp chữ ký không phải ảnh PNG/JPG hợp lệ.",
            code="INVALID_SIGNATURE_IMAGE",
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc

    if fmt not in {"PNG", "WEBP"}:
        raise AppException(
            message="Chữ ký lưu kho phải ở định dạng PNG hoặc WEBP hỗ trợ nền trong suốt.",
            code="SIGNATURE_MUST_BE_PNG",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    settings = get_settings()
    safe_name = (name.strip() or "Chữ ký của tôi")[:120]
    AntivirusService().scan_bytes(raw, f"{safe_name}.png")

    file_id = uuid.uuid4()
    storage_key = f"signatures/{current_user.id}/{file_id}/chu_ky.png"
    storage.put_object(
        bucket=settings.s3_bucket_name,
        key=storage_key,
        data=raw,
        content_type="image/png",
    )
    stored = StoredFile(
        id=file_id,
        owner_user_id=current_user.id,
        bucket=settings.s3_bucket_name,
        storage_key=storage_key,
        original_filename=f"{safe_name}.png",
        mime_type="image/png",
        extension="png",
        size_bytes=len(raw),
        sha256_hash=hashlib.sha256(raw).hexdigest(),
        page_count=1,
        is_encrypted=False,
        is_ai_consented=False,
        expires_at=utc_now() + timedelta(days=3650),
    )
    db.add(stored)
    db.flush()

    sig = UserSignature(
        user_id=current_user.id,
        stored_file_id=stored.id,
        name=safe_name,
        width=width,
        height=height,
    )
    db.add(sig)
    db.commit()
    db.refresh(sig)

    tok = create_download_token(str(stored.id))
    return ApiResponse(
        success=True,
        message="Đã lưu chữ ký vào kho cá nhân thành công.",
        data=SignatureItemResponse(
            id=sig.id,
            name=sig.name,
            width=sig.width,
            height=sig.height,
            file_id=stored.id,
            image_url=f"{settings.api_v1_prefix}/files/{stored.id}/download?token={tok}",
            created_at=sig.created_at,
        ),
    )


@router.delete(
    "/signatures/{signature_id}",
    response_model=ApiResponse[dict],
    summary="Xóa chữ ký khỏi kho cá nhân",
)
def delete_user_signature(
    signature_id: uuid.UUID,
    current_user: User = Depends(require_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[dict]:
    sig = db.scalar(
        select(UserSignature).where(
            UserSignature.id == signature_id,
            UserSignature.user_id == current_user.id,
            UserSignature.deleted_at.is_(None),
        )
    )
    if sig is None:
        raise AppException(
            message="Không tìm thấy chữ ký.",
            code="SIGNATURE_NOT_FOUND",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    sig.deleted_at = utc_now()
    db.commit()
    return ApiResponse(success=True, data={"deleted": True})
