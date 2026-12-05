from __future__ import annotations

import logging
import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.security import utc_now
from app.models.ai import DocumentChunk
from app.models.billing_admin import AuditLog
from app.models.file import StoredFile
from app.models.processing import Batch, ProcessingJob, ProcessingResult
from app.services.storage_service import ObjectStorageBackend, get_storage_backend

logger = logging.getLogger(__name__)

_ACTIVE_STATUSES = {"pending", "queued", "processing"}
_MAX_DELETE_ATTEMPTS = 5


class TTLCleanupService:
    """Dọn dẹp tệp hết hạn trên MinIO và PostgreSQL an toàn, có kiểm chứng và retry."""

    def __init__(
        self,
        db: Session,
        storage: Optional[ObjectStorageBackend] = None,
    ) -> None:
        self.db = db
        self.storage = storage or get_storage_backend()

    def _active_referenced_file_ids(self) -> set[uuid.UUID]:
        active_jobs = list(
            self.db.scalars(
                select(ProcessingJob).where(
                    func.lower(ProcessingJob.status).in_(_ACTIVE_STATUSES)
                )
            ).all()
        )
        protected: set[uuid.UUID] = set()
        active_job_ids: list[uuid.UUID] = []
        for job in active_jobs:
            active_job_ids.append(job.id)
            if job.source_file_id:
                protected.add(job.source_file_id)

        if active_job_ids:
            output_ids = self.db.scalars(
                select(ProcessingResult.output_file_id).where(
                    ProcessingResult.job_id.in_(active_job_ids)
                )
            ).all()
            protected.update(oid for oid in output_ids if oid is not None)

        active_zip_ids = self.db.scalars(
            select(Batch.zip_file_id).where(
                Batch.deleted_at.is_(None),
                func.lower(Batch.status).in_(_ACTIVE_STATUSES),
                Batch.zip_file_id.is_not(None),
            )
        ).all()
        protected.update(zid for zid in active_zip_ids if zid is not None)
        return protected

    def delete_file_physically(
        self,
        stored_file: StoredFile,
        now: datetime,
        audit_action: str = "ttl_file_deleted",
        actor_user_id: Optional[uuid.UUID] = None,
    ) -> bool:
        """Xóa vật lý object trên Storage trước rồi mới chốt metadata DB."""
        if stored_file.deleted_at is not None and stored_file.deletion_status == "deleted":
            return False

        stored_file.deletion_status = "pending_deletion"
        self.db.flush()

        try:
            self.storage.delete_object(stored_file.bucket, stored_file.storage_key)
            if self.storage.object_exists(stored_file.bucket, stored_file.storage_key):
                raise RuntimeError("Đối tượng vẫn tồn tại trên Storage sau lệnh xóa.")
        except Exception as exc:
            stored_file.deletion_status = "delete_failed"
            stored_file.deletion_attempts += 1
            stored_file.last_delete_error = str(exc)[:500]
            self.db.flush()
            logger.warning("Xóa file hết hạn thất bại (%s): %s", stored_file.id, exc)
            return False

        # Xóa dữ liệu chunk AI liên quan (nếu có) và chốt xóa trong DB
        self.db.execute(delete(DocumentChunk).where(DocumentChunk.file_id == stored_file.id))
        stored_file.deleted_at = now
        stored_file.deletion_status = "deleted"
        stored_file.last_delete_error = None
        self.db.add(
            AuditLog(
                actor_user_id=actor_user_id,
                action=audit_action,
                resource_type="file",
                resource_id=str(stored_file.id),
                details_json={
                    "bucket": stored_file.bucket,
                    "storage_key": stored_file.storage_key,
                    "size_bytes": stored_file.size_bytes,
                    "original_filename": stored_file.original_filename,
                },
            )
        )
        self.db.flush()
        return True

    def expire_stale_batches(self, now: Optional[datetime] = None) -> int:
        current = now or utc_now()
        stale_batches = list(
            self.db.scalars(
                select(Batch).where(
                    Batch.deleted_at.is_(None),
                    Batch.expires_at <= current,
                    func.lower(Batch.status) != "expired",
                )
            ).all()
        )
        expired_count = 0
        for batch in stale_batches:
            batch.status = "expired"
            jobs = list(
                self.db.scalars(
                    select(ProcessingJob).where(ProcessingJob.batch_id == batch.id)
                ).all()
            )
            for job in jobs:
                if job.status.lower() in {"pending", "queued"}:
                    job.status = "expired"
            expired_count += 1
        if expired_count:
            self.db.flush()
        return expired_count

    def run_cleanup(
        self,
        batch_size: int = 100,
        now: Optional[datetime] = None,
        actor_user_id: Optional[uuid.UUID] = None,
        audit_action: str = "ttl_file_deleted",
    ) -> dict[str, int]:
        """Quét và dọn dẹp các tệp hết hạn (idempotent, bỏ qua job đang chạy)."""
        current = now or utc_now()
        protected_ids = self._active_referenced_file_ids()

        candidates = list(
            self.db.scalars(
                select(StoredFile)
                .where(
                    StoredFile.deleted_at.is_(None),
                    StoredFile.deletion_attempts < _MAX_DELETE_ATTEMPTS,
                    or_(
                        StoredFile.expires_at <= current,
                        StoredFile.deletion_status == "delete_failed",
                    ),
                )
                .order_by(StoredFile.expires_at.asc())
                .limit(batch_size)
            ).all()
        )

        deleted = 0
        skipped_active = 0
        failed = 0

        for stored_file in candidates:
            if stored_file.id in protected_ids:
                skipped_active += 1
                continue
            ok = self.delete_file_physically(
                stored_file=stored_file,
                now=current,
                audit_action=audit_action,
                actor_user_id=actor_user_id,
            )
            if ok:
                deleted += 1
            else:
                failed += 1

        expired_batches = self.expire_stale_batches(now=current)
        self.db.commit()

        return {
            "scanned": len(candidates),
            "deleted": deleted,
            "skipped_active": skipped_active,
            "failed": failed,
            "expired_batches": expired_batches,
        }
