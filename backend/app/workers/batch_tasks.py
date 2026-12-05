from __future__ import annotations

import uuid

from celery.exceptions import SoftTimeLimitExceeded

from app.core.database import SessionLocal
from app.core.security import utc_now
from app.models.processing import ProcessingJob
from app.services.batch_service import execute_batch_job_item, sync_batch_aggregates
from app.workers.celery_app import celery_app


@celery_app.task(
    name="batch.process_item",
    bind=True,
    acks_late=True,
    reject_on_worker_lost=True,
    max_retries=2,
)
def process_batch_item_task(self, job_id_str: str) -> dict[str, str]:
    """Thực thi xử lý độc lập cho một file trong batch qua Celery."""
    job_uuid = uuid.UUID(job_id_str)
    db = SessionLocal()
    try:
        outcome = execute_batch_job_item(db=db, job_id=job_uuid)
        return {"job_id": job_id_str, "outcome": outcome}
    except SoftTimeLimitExceeded:
        db.rollback()
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_uuid).first()
        if job is not None and job.status.lower() != "cancelled":
            job.status = "failed"
            job.progress_percent = 0
            job.error_message = "Quá thời gian xử lý tối đa của tác vụ batch."
            job.completed_at = utc_now()
            db.commit()
            if job.batch_id:
                sync_batch_aggregates(db, job.batch_id)
                db.commit()
        return {"job_id": job_id_str, "outcome": "timeout"}
    finally:
        db.close()
