from __future__ import annotations

from app.core.database import SessionLocal
from app.services.ttl_cleanup_service import TTLCleanupService
from app.workers.celery_app import celery_app


@celery_app.task(name="system.ttl_cleanup")
def ttl_cleanup_task(batch_size: int = 100) -> dict[str, int]:
    """Celery Beat task dọn dẹp tệp hết hạn trên MinIO và PostgreSQL."""
    db = SessionLocal()
    try:
        service = TTLCleanupService(db=db)
        return service.run_cleanup(batch_size=batch_size)
    finally:
        db.close()
