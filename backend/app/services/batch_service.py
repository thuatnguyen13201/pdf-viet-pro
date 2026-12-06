from __future__ import annotations

import hashlib
import io
import uuid
import zipfile
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import quote

from fastapi import status
from sqlalchemy import desc, func, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.core.security import utc_now
from app.engines.pdf_engine import PdfEngine
from app.models.file import StoredFile
from app.models.processing import Batch, ProcessingJob, ProcessingResult, UserHistory
from app.models.tool import Tool, ToolCategory
from app.models.user import GuestSession, User
from app.repositories.user_repo import UserRepository
from app.schemas.batch import (
    BatchDetailResponse,
    BatchItemResponse,
    BatchProgressResponse,
    BatchResultFileResponse,
    BatchSummaryResponse,
)
from app.services.antivirus_service import AntivirusService
from app.services.runtime_settings_helper import (
    get_effective_batch_max_files,
    get_effective_max_upload_mb,
)
from app.services.storage_service import (
    ObjectStorageBackend,
    create_download_token,
    get_storage_backend,
)
from app.services.tool_catalog_service import ToolCatalogService
from app.services.ttl_cleanup_service import TTLCleanupService

_MULTI_FILE_ONLY_TOOLS = {"merge-pdf", "compare-pdf"}
_TERMINAL_JOB_STATUSES = {"completed", "failed", "cancelled", "expired"}


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _sanitize_filename(filename: str) -> str:
    cleaned = filename.replace("\\", "/").split("/")[-1].strip()
    cleaned = "".join(ch for ch in cleaned if ord(ch) >= 32 and ch not in '<>:"|?*')
    return cleaned or f"tai_lieu_{uuid.uuid4().hex[:8]}.pdf"


def _compute_progress(batch: Batch, jobs: list[ProcessingJob]) -> BatchProgressResponse:
    counts = {
        "pending": 0,
        "queued": 0,
        "processing": 0,
        "completed": 0,
        "failed": 0,
        "cancelled": 0,
        "expired": 0,
    }
    weighted_sum = 0
    for job in jobs:
        st = (job.status or "pending").lower()
        if st not in counts:
            st = "pending"
        counts[st] += 1
        if st in _TERMINAL_JOB_STATUSES:
            weighted_sum += 100
        else:
            weighted_sum += max(0, min(99, int(job.progress_percent or 0)))

    total = len(jobs)
    overall = round(weighted_sum / total) if total > 0 else 0
    in_flight = counts["pending"] + counts["queued"] + counts["processing"]
    is_finished = total > 0 and in_flight == 0

    return BatchProgressResponse(
        batch_id=batch.id,
        status=(batch.status or "pending").lower(),
        total_files=total,
        pending=counts["pending"],
        queued=counts["queued"],
        processing=counts["processing"],
        completed=counts["completed"],
        failed=counts["failed"],
        cancelled=counts["cancelled"],
        expired=counts["expired"],
        overall_progress_percent=overall,
        is_finished=is_finished,
    )


def sync_batch_aggregates(db: Session, batch_id: uuid.UUID) -> Optional[Batch]:
    """Tính lại số liệu và trạng thái tổng của batch từ danh sách ProcessingJob thực tế."""
    batch = db.scalar(select(Batch).where(Batch.id == batch_id))
    if batch is None:
        return None

    jobs = list(
        db.scalars(
            select(ProcessingJob)
            .where(ProcessingJob.batch_id == batch_id)
            .order_by(ProcessingJob.created_at.asc())
        ).all()
    )
    prog = _compute_progress(batch, jobs)
    batch.total_files = prog.total_files
    batch.completed_files = prog.completed
    batch.failed_files = prog.failed
    batch.cancelled_files = prog.cancelled

    if (batch.status or "").lower() == "expired":
        db.flush()
        return batch

    if prog.total_files == 0:
        batch.status = "pending"
    elif prog.processing > 0:
        batch.status = "processing"
    elif prog.queued > 0:
        batch.status = "queued"
    elif prog.pending > 0:
        if prog.cancelled > 0 and prog.completed == 0 and prog.failed == 0:
            batch.status = "processing"
        else:
            batch.status = "pending"
    else:
        batch.completed_at = batch.completed_at or utc_now()
        if prog.expired == prog.total_files:
            batch.status = "expired"
        elif prog.cancelled == prog.total_files:
            batch.status = "cancelled"
        elif prog.completed > 0 and prog.failed == 0 and prog.cancelled == 0:
            batch.status = "completed"
        elif prog.completed > 0:
            batch.status = "partial_failed"
        else:
            batch.status = "failed"

    db.flush()
    return batch


def execute_batch_job_item(
    db: Session,
    job_id: uuid.UUID,
    storage: Optional[ObjectStorageBackend] = None,
    engine: Optional[PdfEngine] = None,
) -> str:
    """Thực thi độc lập 1 file task trong batch. Đảm bảo không chạy trùng và không làm dừng batch nếu lỗi."""
    storage_backend = storage or get_storage_backend()
    pdf_engine = engine or PdfEngine()
    settings = get_settings()

    # Khóa chuyển trạng thái nguyên tử để tránh xử lý trùng lặp
    claim_stmt = (
        update(ProcessingJob)
        .where(
            ProcessingJob.id == job_id,
            func.lower(ProcessingJob.status).in_(["queued", "pending"]),
        )
        .values(status="processing", progress_percent=20, started_at=utc_now())
    )
    claimed = db.execute(claim_stmt)
    db.commit()
    if claimed.rowcount == 0:
        return "skipped_already_claimed"

    job = db.scalar(select(ProcessingJob).where(ProcessingJob.id == job_id))
    if job is None:
        return "missing"

    if job.batch_id:
        batch = db.scalar(select(Batch).where(Batch.id == job.batch_id))
        if batch is None or batch.deleted_at is not None or batch.status.lower() in {"cancelled", "expired"}:
            job.status = "cancelled" if (batch and batch.status.lower() == "cancelled") else "expired"
            job.progress_percent = 0
            db.commit()
            if job.batch_id:
                sync_batch_aggregates(db, job.batch_id)
                db.commit()
            return "cancelled"
        sync_batch_aggregates(db, job.batch_id)
        db.commit()

    # Kiểm tra nếu đã có kết quả trước đó -> tránh tạo kết quả trùng
    existing_result = db.scalar(select(ProcessingResult).where(ProcessingResult.job_id == job.id))
    if existing_result is not None:
        job.status = "completed"
        job.progress_percent = 100
        job.completed_at = job.completed_at or utc_now()
        db.commit()
        if job.batch_id:
            sync_batch_aggregates(db, job.batch_id)
            db.commit()
        return "completed_existing"

    try:
        tool = db.scalar(select(Tool).where(Tool.id == job.tool_id))
        source_file = db.scalar(select(StoredFile).where(StoredFile.id == job.source_file_id))
        if tool is None or source_file is None or source_file.deleted_at is not None:
            raise AppException(
                message="Không tìm thấy công cụ hoặc tệp nguồn của tác vụ.",
                code="BATCH_ITEM_SOURCE_MISSING",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        raw_bytes = storage_backend.get_object(source_file.bucket, source_file.storage_key)
        job.progress_percent = 50
        db.commit()

        # Kiểm tra nếu người dùng vừa hủy trong lúc chuẩn bị
        db.refresh(job)
        if job.status.lower() == "cancelled":
            if job.batch_id:
                sync_batch_aggregates(db, job.batch_id)
                db.commit()
            return "cancelled"

        output = pdf_engine.process(
            tool_slug=tool.slug,
            files=[(source_file.original_filename, raw_bytes)],
            options=job.options_json or {},
        )

        # Kiểm tra lần nữa sau xử lý để tránh lưu kết quả khi đã hủy
        db.refresh(job)
        if job.status.lower() == "cancelled":
            if job.batch_id:
                sync_batch_aggregates(db, job.batch_id)
                db.commit()
            return "cancelled"

        ttl_hours = (
            settings.member_file_ttl_hours
            if job.owner_user_id is not None
            else settings.guest_file_ttl_hours
        )
        now = utc_now()
        out_id = uuid.uuid4()
        safe_out_name = _sanitize_filename(output.filename)
        out_key = f"outputs/batch/{out_id}_{safe_out_name}"
        storage_backend.put_object(
            bucket=settings.s3_bucket_name,
            key=out_key,
            data=output.data,
            content_type=output.mime_type,
        )

        out_file = StoredFile(
            id=out_id,
            owner_user_id=job.owner_user_id,
            guest_session_id=job.guest_session_id,
            bucket=settings.s3_bucket_name,
            storage_key=out_key,
            original_filename=safe_out_name,
            mime_type=output.mime_type,
            extension=output.extension,
            size_bytes=len(output.data),
            sha256_hash=hashlib.sha256(output.data).hexdigest(),
            page_count=output.output_page_count,
            is_encrypted=False,
            is_ai_consented=False,
            expires_at=now + timedelta(hours=ttl_hours),
        )
        db.add(out_file)
        db.flush()

        db.add(
            ProcessingResult(
                job_id=job.id,
                output_file_id=out_file.id,
                input_size_bytes=len(raw_bytes),
                output_size_bytes=len(output.data),
                metadata_json=output.details,
            )
        )
        db.add(
            UserHistory(
                user_id=job.owner_user_id,
                guest_session_id=job.guest_session_id,
                job_id=job.id,
                tool_slug=tool.slug,
                action_summary=f"[Hàng loạt] {tool.name}: {source_file.original_filename} -> {safe_out_name}",
                status="completed",
            )
        )
        job.status = "completed"
        job.progress_percent = 100
        job.error_message = None
        job.completed_at = now
        db.commit()

        if job.batch_id:
            sync_batch_aggregates(db, job.batch_id)
            db.commit()
        return "completed"
    except Exception as exc:
        db.rollback()
        err_msg = exc.message if isinstance(exc, AppException) else str(exc)
        job = db.scalar(select(ProcessingJob).where(ProcessingJob.id == job_id))
        if job is not None and job.status.lower() != "cancelled":
            job.status = "failed"
            job.progress_percent = 0
            job.error_message = (err_msg or "Lỗi xử lý file.")[:1000]
            job.completed_at = utc_now()
            db.commit()
            if job.batch_id:
                sync_batch_aggregates(db, job.batch_id)
                db.commit()
        return "failed"


class BatchService:
    """Quản lý nghiệp vụ Batch Processing theo chuẩn Production."""

    def __init__(
        self,
        db: Session,
        user_repo: UserRepository,
        storage: Optional[ObjectStorageBackend] = None,
        antivirus: Optional[AntivirusService] = None,
    ) -> None:
        self.db = db
        self.user_repo = user_repo
        self.storage = storage or get_storage_backend()
        self.antivirus = antivirus or AntivirusService()
        self.settings = get_settings()

    def _ensure_tool(self, tool_slug: str) -> Tool:
        tool = self.db.scalar(select(Tool).where(Tool.slug == tool_slug))
        if tool is not None:
            return tool
        catalog = ToolCatalogService().get_catalog()
        for cat_schema in catalog.categories:
            for item in cat_schema.tools:
                if item.slug == tool_slug:
                    cat = self.db.scalar(
                        select(ToolCategory).where(ToolCategory.slug == cat_schema.slug)
                    )
                    if cat is None:
                        cat = ToolCategory(
                            slug=cat_schema.slug,
                            name=cat_schema.name,
                            description=cat_schema.description,
                        )
                        self.db.add(cat)
                        self.db.flush()
                    tool = Tool(
                        category_id=cat.id,
                        tool_number=item.tool_number,
                        slug=item.slug,
                        name=item.name,
                        description=item.description,
                        status=item.status,
                        is_guest_allowed=item.is_guest_allowed,
                        is_popular=item.is_popular,
                    )
                    self.db.add(tool)
                    self.db.flush()
                    return tool
        raise AppException(
            message=f"Không tìm thấy công cụ '{tool_slug}'.",
            code="TOOL_NOT_FOUND",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    def _build_actor_key(
        self,
        user: Optional[User],
        guest_session: Optional[GuestSession],
        raw_key: Optional[str],
    ) -> Optional[str]:
        if not raw_key or not raw_key.strip():
            return None
        actor = f"u:{user.id}" if user else (f"g:{guest_session.id}" if guest_session else "anon")
        return hashlib.sha256(f"{actor}:{raw_key.strip()}".encode("utf-8")).hexdigest()

    def _get_owned_batch(
        self,
        batch_id: uuid.UUID,
        user: Optional[User],
        guest_session: Optional[GuestSession],
    ) -> Batch:
        batch = self.db.scalar(
            select(Batch).where(Batch.id == batch_id, Batch.deleted_at.is_(None))
        )
        if batch is None:
            raise AppException(
                message="Không tìm thấy tác vụ xử lý hàng loạt.",
                code="BATCH_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if user is not None:
            if batch.owner_user_id != user.id:
                raise AppException(
                    message="Bạn không có quyền truy cập batch này.",
                    code="BATCH_ACCESS_DENIED",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
        elif guest_session is not None:
            if batch.guest_session_id != guest_session.id:
                raise AppException(
                    message="Bạn không có quyền truy cập batch của phiên khác.",
                    code="BATCH_ACCESS_DENIED",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
        else:
            raise AppException(
                message="Thiếu thông tin định danh người dùng hoặc phiên khách.",
                code="BATCH_IDENTITY_REQUIRED",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )
        return batch

    def _dispatch_job_tasks(self, job_ids: list[uuid.UUID]) -> None:
        from app.workers.batch_tasks import process_batch_item_task

        for jid in job_ids:
            async_res = process_batch_item_task.apply_async(
                args=[str(jid)],
                soft_time_limit=self.settings.batch_task_timeout_seconds,
                time_limit=self.settings.batch_task_timeout_seconds + 30,
            )
            job = self.db.scalar(select(ProcessingJob).where(ProcessingJob.id == jid))
            if job is not None and async_res and getattr(async_res, "id", None):
                job.celery_task_id = str(async_res.id)
        self.db.flush()

    def _to_detail_response(self, batch: Batch) -> BatchDetailResponse:
        jobs = list(
            self.db.scalars(
                select(ProcessingJob)
                .where(ProcessingJob.batch_id == batch.id)
                .order_by(ProcessingJob.created_at.asc())
            ).all()
        )
        progress = _compute_progress(batch, jobs)
        items: list[BatchItemResponse] = []
        completed_count = 0

        for job in jobs:
            src = (
                self.db.scalar(select(StoredFile).where(StoredFile.id == job.source_file_id))
                if job.source_file_id
                else None
            )
            res_row = self.db.scalar(
                select(ProcessingResult).where(ProcessingResult.job_id == job.id)
            )
            out_file = (
                self.db.scalar(
                    select(StoredFile).where(
                        StoredFile.id == res_row.output_file_id,
                        StoredFile.deleted_at.is_(None),
                    )
                )
                if res_row
                else None
            )
            dl_url: Optional[str] = None
            if out_file is not None and job.status.lower() == "completed":
                completed_count += 1
                token = create_download_token(str(out_file.id))
                dl_url = f"/api/v1/pdf/files/{out_file.id}/download?token={quote(token)}"

            items.append(
                BatchItemResponse(
                    job_id=job.id,
                    source_file_id=job.source_file_id,
                    source_filename=src.original_filename if src else "Tệp không xác định",
                    input_size_bytes=src.size_bytes if src else 0,
                    status=(job.status or "pending").lower(),
                    progress_percent=int(job.progress_percent or 0),
                    retry_count=int(job.retry_count or 0),
                    error_message=job.error_message,
                    output_file_id=out_file.id if out_file else None,
                    output_filename=out_file.original_filename if out_file else None,
                    output_size_bytes=out_file.size_bytes if out_file else None,
                    download_url=dl_url,
                    started_at=job.started_at,
                    completed_at=job.completed_at,
                )
            )

        zip_url = f"/api/v1/batch/{batch.id}/download" if completed_count > 0 else None
        return BatchDetailResponse(
            id=batch.id,
            tool_slug=batch.tool_slug,
            status=(batch.status or "pending").lower(),
            options=batch.options_json or {},
            total_files=progress.total_files,
            completed_files=progress.completed,
            failed_files=progress.failed,
            cancelled_files=progress.cancelled,
            overall_progress_percent=progress.overall_progress_percent,
            created_at=batch.created_at,
            started_at=batch.started_at,
            completed_at=batch.completed_at,
            expires_at=batch.expires_at,
            zip_download_url=zip_url,
            items=items,
        )

    def create_batch(
        self,
        tool_slug: str,
        uploaded_files: list[tuple[str, str, bytes]],
        options: dict[str, Any],
        user: Optional[User],
        guest_session: Optional[GuestSession],
        idempotency_key: Optional[str] = None,
    ) -> BatchDetailResponse:
        if user is None and guest_session is None:
            raise AppException(
                message="Thiếu phiên khách hoặc tài khoản đăng nhập để tạo batch.",
                code="BATCH_IDENTITY_REQUIRED",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        if not uploaded_files:
            raise AppException(
                message="Vui lòng chọn ít nhất một tệp để xử lý hàng loạt.",
                code="NO_FILES_PROVIDED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        max_batch_files = get_effective_batch_max_files(self.db)
        if len(uploaded_files) > max_batch_files:
            raise AppException(
                message=f"Mỗi batch chỉ hỗ trợ tối đa {max_batch_files} tệp.",
                code="BATCH_FILE_LIMIT_EXCEEDED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if tool_slug in _MULTI_FILE_ONLY_TOOLS:
            raise AppException(
                message=f"Công cụ '{tool_slug}' cần ghép/so sánh nhiều tệp thành một kết quả, không áp dụng chế độ chạy từng tệp hàng loạt.",
                code="UNSUPPORTED_BATCH_TOOL",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        actor_idem_key = self._build_actor_key(user, guest_session, idempotency_key)
        if actor_idem_key:
            existing = self.db.scalar(
                select(Batch).where(
                    Batch.actor_idempotency_key == actor_idem_key,
                    Batch.deleted_at.is_(None),
                )
            )
            if existing is not None:
                return self._to_detail_response(existing)

        tool = self._ensure_tool(tool_slug)
        if tool.status != "active":
            raise AppException(
                message=f"Công cụ '{tool.name}' chưa sẵn sàng cho xử lý hàng loạt.",
                code="TOOL_NOT_ACTIVE",
                status_code=status.HTTP_501_NOT_IMPLEMENTED,
            )

        if user is None and guest_session is not None:
            if guest_session.daily_usage_count >= guest_session.daily_limit:
                raise AppException(
                    message=f"Bạn đã dùng hết {guest_session.daily_limit} lượt miễn phí hôm nay. Vui lòng đăng ký thành viên.",
                    code="GUEST_QUOTA_EXCEEDED",
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                )

        # Kiểm tra rỗng, dung lượng và quét ClamAV cho toàn bộ tệp trước khi tạo Batch
        effective_max_mb = get_effective_max_upload_mb(self.db)
        effective_max_bytes = effective_max_mb * 1024 * 1024
        sanitized_files: list[tuple[str, str, bytes]] = []
        for fname, mime_type, raw_bytes in uploaded_files:
            if not raw_bytes:
                raise AppException(
                    message=f"Tệp '{fname}' bị rỗng (0 byte).",
                    code="EMPTY_FILE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            if len(raw_bytes) > effective_max_bytes:
                raise AppException(
                    message=f"Tệp '{fname}' vượt quá giới hạn {effective_max_mb} MB.",
                    code="FILE_TOO_LARGE",
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                )
            safe_name = _sanitize_filename(fname)
            self.antivirus.scan_bytes(raw_bytes, safe_name)
            sanitized_files.append((safe_name, mime_type or "application/octet-stream", raw_bytes))

        now = utc_now()
        ttl_hours = (
            self.settings.member_file_ttl_hours
            if user is not None
            else self.settings.guest_file_ttl_hours
        )
        expires_at = now + timedelta(hours=ttl_hours)

        batch = Batch(
            owner_user_id=user.id if user else None,
            guest_session_id=guest_session.id if guest_session else None,
            tool_slug=tool.slug,
            status="pending",
            options_json=options or {},
            actor_idempotency_key=actor_idem_key,
            total_files=len(sanitized_files),
            expires_at=expires_at,
        )
        self.db.add(batch)
        self.db.flush()

        for safe_name, mime_type, raw_bytes in sanitized_files:
            file_id = uuid.uuid4()
            ext = safe_name.rsplit(".", 1)[-1].lower() if "." in safe_name else "bin"
            key = f"uploads/batch/{batch.id}/{file_id}_{safe_name}"
            self.storage.put_object(
                bucket=self.settings.s3_bucket_name,
                key=key,
                data=raw_bytes,
                content_type=mime_type,
            )
            sf = StoredFile(
                id=file_id,
                owner_user_id=user.id if user else None,
                guest_session_id=guest_session.id if guest_session else None,
                bucket=self.settings.s3_bucket_name,
                storage_key=key,
                original_filename=safe_name,
                mime_type=mime_type,
                extension=ext,
                size_bytes=len(raw_bytes),
                sha256_hash=hashlib.sha256(raw_bytes).hexdigest(),
                expires_at=expires_at,
            )
            self.db.add(sf)
            self.db.flush()

            job = ProcessingJob(
                batch_id=batch.id,
                owner_user_id=user.id if user else None,
                guest_session_id=guest_session.id if guest_session else None,
                tool_id=tool.id,
                source_file_id=sf.id,
                status="pending",
                progress_percent=0,
                options_json=options or {},
            )
            self.db.add(job)

        self.db.commit()
        self.db.refresh(batch)
        return self._to_detail_response(batch)

    def start_batch(
        self,
        batch_id: uuid.UUID,
        user: Optional[User],
        guest_session: Optional[GuestSession],
        dispatch: bool = True,
    ) -> BatchDetailResponse:
        batch = self._get_owned_batch(batch_id, user, guest_session)
        if _ensure_utc(batch.expires_at) <= utc_now() or batch.status.lower() == "expired":
            batch.status = "expired"
            self.db.commit()
            raise AppException(
                message="Batch đã hết hạn lưu trữ.",
                code="BATCH_EXPIRED",
                status_code=status.HTTP_410_GONE,
            )
        if batch.status.lower() == "cancelled":
            raise AppException(
                message="Batch đã bị hủy trước đó.",
                code="BATCH_CANCELLED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        jobs = list(
            self.db.scalars(
                select(ProcessingJob)
                .where(ProcessingJob.batch_id == batch.id)
                .order_by(ProcessingJob.created_at.asc())
            ).all()
        )
        pending_ids: list[uuid.UUID] = []
        for job in jobs:
            if job.status.lower() == "pending":
                job.status = "queued"
                pending_ids.append(job.id)

        if not pending_ids and batch.status.lower() in {"queued", "processing", "completed"}:
            return self._to_detail_response(batch)

        if user is None and guest_session is not None and batch.started_at is None:
            self.user_repo.increment_guest_usage(guest_session)

        batch.status = "queued"
        batch.started_at = batch.started_at or utc_now()
        self.db.commit()

        if dispatch and pending_ids:
            self._dispatch_job_tasks(pending_ids)
            self.db.commit()

        self.db.refresh(batch)
        return self._to_detail_response(batch)

    def list_batches(
        self,
        user: Optional[User],
        guest_session: Optional[GuestSession],
        limit: int = 30,
    ) -> list[BatchSummaryResponse]:
        stmt = select(Batch).where(Batch.deleted_at.is_(None)).order_by(desc(Batch.created_at)).limit(limit)
        if user is not None:
            stmt = stmt.where(Batch.owner_user_id == user.id)
        elif guest_session is not None:
            stmt = stmt.where(Batch.guest_session_id == guest_session.id)
        else:
            return []

        rows = list(self.db.scalars(stmt).all())
        summaries: list[BatchSummaryResponse] = []
        for batch in rows:
            jobs = list(
                self.db.scalars(select(ProcessingJob).where(ProcessingJob.batch_id == batch.id)).all()
            )
            prog = _compute_progress(batch, jobs)
            summaries.append(
                BatchSummaryResponse(
                    id=batch.id,
                    tool_slug=batch.tool_slug,
                    status=prog.status,
                    total_files=prog.total_files,
                    completed_files=prog.completed,
                    failed_files=prog.failed,
                    cancelled_files=prog.cancelled,
                    overall_progress_percent=prog.overall_progress_percent,
                    created_at=batch.created_at,
                    completed_at=batch.completed_at,
                    expires_at=batch.expires_at,
                )
            )
        return summaries

    def get_batch_detail(
        self,
        batch_id: uuid.UUID,
        user: Optional[User],
        guest_session: Optional[GuestSession],
    ) -> BatchDetailResponse:
        batch = self._get_owned_batch(batch_id, user, guest_session)
        return self._to_detail_response(batch)

    def get_batch_progress(
        self,
        batch_id: uuid.UUID,
        user: Optional[User],
        guest_session: Optional[GuestSession],
    ) -> BatchProgressResponse:
        batch = self._get_owned_batch(batch_id, user, guest_session)
        jobs = list(
            self.db.scalars(select(ProcessingJob).where(ProcessingJob.batch_id == batch.id)).all()
        )
        return _compute_progress(batch, jobs)

    def cancel_batch(
        self,
        batch_id: uuid.UUID,
        user: Optional[User],
        guest_session: Optional[GuestSession],
    ) -> BatchDetailResponse:
        from app.workers.celery_app import celery_app

        batch = self._get_owned_batch(batch_id, user, guest_session)
        jobs = list(
            self.db.scalars(select(ProcessingJob).where(ProcessingJob.batch_id == batch.id)).all()
        )
        now = utc_now()
        for job in jobs:
            if job.status.lower() in {"pending", "queued", "processing"}:
                if job.celery_task_id:
                    try:
                        celery_app.control.revoke(job.celery_task_id, terminate=True)
                    except Exception:
                        pass
                job.status = "cancelled"
                job.completed_at = now

        sync_batch_aggregates(self.db, batch.id)
        batch.status = "cancelled" if batch.completed_files == 0 else "partial_failed"
        batch.completed_at = batch.completed_at or now
        self.db.commit()
        self.db.refresh(batch)
        return self._to_detail_response(batch)

    def retry_failed_items(
        self,
        batch_id: uuid.UUID,
        user: Optional[User],
        guest_session: Optional[GuestSession],
        dispatch: bool = True,
    ) -> BatchDetailResponse:
        batch = self._get_owned_batch(batch_id, user, guest_session)
        if _ensure_utc(batch.expires_at) <= utc_now():
            raise AppException(
                message="Batch đã hết hạn, không thể thử lại.",
                code="BATCH_EXPIRED",
                status_code=status.HTTP_410_GONE,
            )

        jobs = list(
            self.db.scalars(select(ProcessingJob).where(ProcessingJob.batch_id == batch.id)).all()
        )
        retry_ids: list[uuid.UUID] = []
        for job in jobs:
            if job.status.lower() == "failed":
                if int(job.retry_count or 0) >= self.settings.batch_task_max_retries:
                    continue
                job.retry_count += 1
                job.status = "queued"
                job.progress_percent = 0
                job.error_message = None
                job.completed_at = None
                retry_ids.append(job.id)

        if not retry_ids:
            raise AppException(
                message="Không có tệp lỗi nào còn lượt thử lại trong batch này.",
                code="NO_RETRYABLE_BATCH_ITEMS",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        batch.zip_file_id = None
        batch.status = "queued"
        batch.completed_at = None
        sync_batch_aggregates(self.db, batch.id)
        self.db.commit()

        if dispatch:
            self._dispatch_job_tasks(retry_ids)
            self.db.commit()

        self.db.refresh(batch)
        return self._to_detail_response(batch)

    def get_batch_results(
        self,
        batch_id: uuid.UUID,
        user: Optional[User],
        guest_session: Optional[GuestSession],
    ) -> list[BatchResultFileResponse]:
        detail = self.get_batch_detail(batch_id, user, guest_session)
        out: list[BatchResultFileResponse] = []
        for item in detail.items:
            if (
                item.status == "completed"
                and item.output_file_id is not None
                and item.output_filename is not None
                and item.download_url is not None
            ):
                out.append(
                    BatchResultFileResponse(
                        job_id=item.job_id,
                        source_filename=item.source_filename,
                        output_file_id=item.output_file_id,
                        output_filename=item.output_filename,
                        output_size_bytes=item.output_size_bytes or 0,
                        download_url=item.download_url,
                        expires_at=detail.expires_at,
                    )
                )
        return out

    def build_results_zip(
        self,
        batch_id: uuid.UUID,
        user: Optional[User],
        guest_session: Optional[GuestSession],
    ) -> tuple[bytes, str]:
        batch = self._get_owned_batch(batch_id, user, guest_session)
        if _ensure_utc(batch.expires_at) <= utc_now():
            raise AppException(
                message="Batch đã hết hạn lưu trữ.",
                code="BATCH_EXPIRED",
                status_code=status.HTTP_410_GONE,
            )

        jobs = list(
            self.db.scalars(
                select(ProcessingJob)
                .where(ProcessingJob.batch_id == batch.id)
                .order_by(ProcessingJob.created_at.asc())
            ).all()
        )
        buffer = io.BytesIO()
        added = 0
        used_names: dict[str, int] = {}

        with zipfile.ZipFile(buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            for job in jobs:
                if job.status.lower() != "completed":
                    continue
                res_row = self.db.scalar(
                    select(ProcessingResult).where(ProcessingResult.job_id == job.id)
                )
                if res_row is None:
                    continue
                out_file = self.db.scalar(
                    select(StoredFile).where(
                        StoredFile.id == res_row.output_file_id,
                        StoredFile.deleted_at.is_(None),
                    )
                )
                if out_file is None:
                    continue
                try:
                    data = self.storage.get_object(out_file.bucket, out_file.storage_key)
                except Exception:
                    continue

                arcname = out_file.original_filename
                if arcname in used_names:
                    used_names[arcname] += 1
                    stem, dot, ext = arcname.rpartition(".")
                    if dot:
                        arcname = f"{stem}_{used_names[arcname]}.{ext}"
                    else:
                        arcname = f"{arcname}_{used_names[arcname]}"
                else:
                    used_names[arcname] = 1
                zf.writestr(arcname, data)
                added += 1

        if added == 0:
            raise AppException(
                message="Chưa có tệp kết quả hoàn tất nào để nén ZIP.",
                code="BATCH_NO_RESULTS_TO_ZIP",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        zip_name = f"pdfviet_batch_{batch.tool_slug}_{str(batch.id)[:8]}.zip"
        return buffer.getvalue(), zip_name

    def delete_batch(
        self,
        batch_id: uuid.UUID,
        user: Optional[User],
        guest_session: Optional[GuestSession],
    ) -> None:
        from app.workers.celery_app import celery_app

        batch = self._get_owned_batch(batch_id, user, guest_session)
        jobs = list(
            self.db.scalars(select(ProcessingJob).where(ProcessingJob.batch_id == batch.id)).all()
        )
        now = utc_now()
        file_ids: set[uuid.UUID] = set()
        if batch.zip_file_id:
            file_ids.add(batch.zip_file_id)

        for job in jobs:
            if job.celery_task_id and job.status.lower() in {"pending", "queued", "processing"}:
                try:
                    celery_app.control.revoke(job.celery_task_id, terminate=True)
                except Exception:
                    pass
            if job.status.lower() in {"pending", "queued", "processing"}:
                job.status = "cancelled"
                job.completed_at = now
            if job.source_file_id:
                file_ids.add(job.source_file_id)
            res_row = self.db.scalar(
                select(ProcessingResult).where(ProcessingResult.job_id == job.id)
            )
            if res_row and res_row.output_file_id:
                file_ids.add(res_row.output_file_id)

        cleanup = TTLCleanupService(db=self.db, storage=self.storage)
        for fid in file_ids:
            sf = self.db.scalar(
                select(StoredFile).where(StoredFile.id == fid, StoredFile.deleted_at.is_(None))
            )
            if sf is not None:
                cleanup.delete_file_physically(
                    stored_file=sf,
                    now=now,
                    audit_action="batch_file_deleted",
                    actor_user_id=user.id if user else None,
                )

        batch.deleted_at = now
        self.db.commit()
