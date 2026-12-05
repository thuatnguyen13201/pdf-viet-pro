from __future__ import annotations

import hashlib
import io
import uuid
import zipfile
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch

import pymupdf
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.pdf import get_storage
from app.core.security import utc_now
from app.main import app
from app.models.ai import DocumentChunk
from app.models.billing_admin import AuditLog
from app.models.file import StoredFile
from app.models.processing import Batch, ProcessingJob, ProcessingResult
from app.models.tool import Tool, ToolCategory
from app.services.batch_service import execute_batch_job_item
from app.services.storage_service import InMemoryStorageBackend
from app.services.ttl_cleanup_service import TTLCleanupService
from tests.conftest import build_minimal_pdf_bytes


def _seed_tool(db_session: Session, slug: str = "compress-medium") -> Tool:
    tool = db_session.scalar(select(Tool).where(Tool.slug == slug))
    if tool is not None:
        return tool
    cat = ToolCategory(slug="test-cat", name="Test Category")
    db_session.add(cat)
    db_session.flush()
    tool = Tool(
        category_id=cat.id,
        tool_number=99,
        slug=slug,
        name="Nén PDF vừa",
        description="Test",
        status="active",
        is_guest_allowed=True,
    )
    db_session.add(tool)
    db_session.commit()
    return tool


def test_ttl_cleanup_deletes_expired_skips_active_and_retries_on_storage_error(
    db_session: Session,
) -> None:
    storage = InMemoryStorageBackend()
    tool = _seed_tool(db_session)
    now = utc_now()

    # 1. File đã hết hạn kèm DocumentChunk -> phải bị xóa vật lý
    expired_bytes = b"%PDF-1.4 expired"
    exp_key = "uploads/expired.pdf"
    storage.put_object("pdfviet-files", exp_key, expired_bytes, "application/pdf")
    exp_file = StoredFile(
        bucket="pdfviet-files",
        storage_key=exp_key,
        original_filename="expired.pdf",
        mime_type="application/pdf",
        extension="pdf",
        size_bytes=len(expired_bytes),
        sha256_hash=hashlib.sha256(expired_bytes).hexdigest(),
        expires_at=now - timedelta(hours=2),
    )
    db_session.add(exp_file)
    db_session.flush()
    db_session.add(
        DocumentChunk(file_id=exp_file.id, page_number=1, chunk_index=0, content="Chunk cũ")
    )

    # 2. File đã hết hạn nhưng đang có job Processing -> phải được giữ lại
    active_key = "uploads/active.pdf"
    storage.put_object("pdfviet-files", active_key, b"%PDF-1.4 active", "application/pdf")
    active_file = StoredFile(
        bucket="pdfviet-files",
        storage_key=active_key,
        original_filename="active.pdf",
        mime_type="application/pdf",
        extension="pdf",
        size_bytes=15,
        sha256_hash=hashlib.sha256(b"%PDF-1.4 active").hexdigest(),
        expires_at=now - timedelta(minutes=10),
    )
    db_session.add(active_file)
    db_session.flush()
    db_session.add(
        ProcessingJob(
            tool_id=tool.id,
            source_file_id=active_file.id,
            status="processing",
            progress_percent=50,
        )
    )

    # 3. File còn hạn -> không bị xóa
    fresh_key = "uploads/fresh.pdf"
    storage.put_object("pdfviet-files", fresh_key, b"%PDF-1.4 fresh", "application/pdf")
    fresh_file = StoredFile(
        bucket="pdfviet-files",
        storage_key=fresh_key,
        original_filename="fresh.pdf",
        mime_type="application/pdf",
        extension="pdf",
        size_bytes=14,
        sha256_hash=hashlib.sha256(b"%PDF-1.4 fresh").hexdigest(),
        expires_at=now + timedelta(hours=12),
    )
    db_session.add(fresh_file)
    db_session.commit()

    # Chạy cleanup lần 1
    svc = TTLCleanupService(db=db_session, storage=storage)
    summary1 = svc.run_cleanup(now=now)
    assert summary1["deleted"] == 1
    assert summary1["skipped_active"] == 1

    assert not storage.object_exists("pdfviet-files", exp_key)
    assert storage.object_exists("pdfviet-files", active_key)
    assert storage.object_exists("pdfviet-files", fresh_key)

    db_session.refresh(exp_file)
    assert exp_file.deleted_at is not None
    assert exp_file.deletion_status == "deleted"
    assert db_session.scalars(select(DocumentChunk)).all() == []
    assert db_session.scalar(select(AuditLog).where(AuditLog.action == "ttl_file_deleted")) is not None

    # Chạy lại (idempotent) -> không xóa trùng
    summary2 = svc.run_cleanup(now=now)
    assert summary2["deleted"] == 0

    # Mô phỏng MinIO lỗi khi xóa file mới hết hạn -> delete_failed và retry thành công khi MinIO phục hồi
    fail_key = "uploads/fail_retry.pdf"
    storage.put_object("pdfviet-files", fail_key, b"%PDF-1.4 fail", "application/pdf")
    fail_file = StoredFile(
        bucket="pdfviet-files",
        storage_key=fail_key,
        original_filename="fail_retry.pdf",
        mime_type="application/pdf",
        extension="pdf",
        size_bytes=13,
        sha256_hash=hashlib.sha256(b"%PDF-1.4 fail").hexdigest(),
        expires_at=now - timedelta(minutes=5),
    )
    db_session.add(fail_file)
    db_session.commit()

    with patch.object(storage, "delete_object", side_effect=RuntimeError("MinIO down")):
        res_fail = svc.run_cleanup(now=now)
        assert res_fail["failed"] == 1
    db_session.refresh(fail_file)
    assert fail_file.deletion_status == "delete_failed"
    assert fail_file.deletion_attempts == 1
    assert fail_file.deleted_at is None

    # MinIO hoạt động trở lại -> lần quét sau tự dọn sạch
    res_retry = svc.run_cleanup(now=now)
    assert res_retry["deleted"] == 1
    db_session.refresh(fail_file)
    assert fail_file.deletion_status == "deleted"
    assert not storage.object_exists("pdfviet-files", fail_key)


def test_batch_full_lifecycle_partial_failure_zip_idempotency_and_isolation(
    client: TestClient,
    db_session: Session,
) -> None:
    storage = InMemoryStorageBackend()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        # Đăng ký 2 người dùng để kiểm tra cách ly dữ liệu batch
        reg_a = client.post(
            "/api/v1/auth/register",
            json={
                "email": "batcha@pdfviet.vn",
                "password": "StrongPassword@2026",
                "full_name": "Batch User A",
            },
        ).json()["data"]
        headers_a = {"Authorization": f"Bearer {reg_a['access_token']}"}

        reg_b = client.post(
            "/api/v1/auth/register",
            json={
                "email": "batchb@pdfviet.vn",
                "password": "StrongPassword@2026",
                "full_name": "Batch User B",
            },
        ).json()["data"]
        headers_b = {"Authorization": f"Bearer {reg_b['access_token']}"}

        pdf_ok_1 = build_minimal_pdf_bytes()
        pdf_ok_2 = build_minimal_pdf_bytes()
        pdf_corrupt = b"%PDF-1.4-this-is-corrupted-body-content"

        # 1. Tạo batch + chống gửi lặp Idempotency-Key
        idem_headers = {**headers_a, "Idempotency-Key": "batch-submit-001"}
        create_res1 = client.post(
            "/api/v1/batch",
            headers=idem_headers,
            data={"tool_slug": "compress-medium", "options_json": "{}"},
            files=[
                ("files", ("doc1.pdf", pdf_ok_1, "application/pdf")),
                ("files", ("doc2.pdf", pdf_ok_2, "application/pdf")),
                ("files", ("broken.pdf", pdf_corrupt, "application/pdf")),
            ],
        )
        assert create_res1.status_code == 201
        batch_data = create_res1.json()["data"]
        batch_id = batch_data["id"]
        assert batch_data["total_files"] == 3
        assert batch_data["status"] == "pending"

        # Gửi lại cùng Idempotency-Key -> trả về đúng batch cũ, không tạo trùng
        create_res2 = client.post(
            "/api/v1/batch",
            headers=idem_headers,
            data={"tool_slug": "compress-medium", "options_json": "{}"},
            files=[
                ("files", ("doc1.pdf", pdf_ok_1, "application/pdf")),
            ],
        )
        assert create_res2.status_code == 201
        assert create_res2.json()["data"]["id"] == batch_id

        # 2. User B không được phép xem / start / hủy / xóa batch của User A
        assert client.get(f"/api/v1/batch/{batch_id}", headers=headers_b).status_code == 403
        assert client.post(f"/api/v1/batch/{batch_id}/start", headers=headers_b).status_code == 403
        assert client.post(f"/api/v1/batch/{batch_id}/cancel", headers=headers_b).status_code == 403
        assert client.get(f"/api/v1/batch/{batch_id}/download", headers=headers_b).status_code == 403
        assert client.delete(f"/api/v1/batch/{batch_id}", headers=headers_b).status_code == 403

        # 3. Bắt đầu batch (mock dispatch Celery để không cần broker Redis thật trong unit test)
        with patch(
            "app.workers.batch_tasks.process_batch_item_task.apply_async",
            side_effect=lambda *a, **kw: SimpleNamespace(id=str(uuid.uuid4())),
        ):
            start_res = client.post(f"/api/v1/batch/{batch_id}/start", headers=headers_a)
            assert start_res.status_code == 200
            assert start_res.json()["data"]["status"] == "queued"

        # 4. Chạy từng job item độc lập như Worker thật + kiểm tra chống chạy trùng
        jobs = list(
            db_session.scalars(
                select(ProcessingJob)
                .where(ProcessingJob.batch_id == uuid.UUID(batch_id))
                .order_by(ProcessingJob.created_at.asc())
            ).all()
        )
        assert len(jobs) == 3

        outcomes = [execute_batch_job_item(db=db_session, job_id=j.id, storage=storage) for j in jobs]
        assert outcomes == ["completed", "completed", "failed"]

        # Gọi lại execute_batch_job_item trên job đã chạy -> bị bỏ qua, không tạo kết quả trùng
        assert execute_batch_job_item(db=db_session, job_id=jobs[0].id, storage=storage) == "skipped_already_claimed"
        assert (
            len(
                db_session.scalars(
                    select(ProcessingResult).where(ProcessingResult.job_id == jobs[0].id)
                ).all()
            )
            == 1
        )

        # 5. Kiểm tra tiến độ thực tế và kết quả
        prog_res = client.get(f"/api/v1/batch/{batch_id}/progress", headers=headers_a)
        assert prog_res.status_code == 200
        prog = prog_res.json()["data"]
        assert prog["completed"] == 2
        assert prog["failed"] == 1
        assert prog["overall_progress_percent"] == 100
        assert prog["is_finished"] is True
        assert prog["status"] == "partial_failed"

        # 6. Tải gói ZIP kết quả và kiểm tra nội dung PDF bên trong
        zip_res = client.get(f"/api/v1/batch/{batch_id}/download", headers=headers_a)
        assert zip_res.status_code == 200
        with zipfile.ZipFile(io.BytesIO(zip_res.content), "r") as zf:
            names = zf.namelist()
            assert len(names) == 2
            for name in names:
                pdf_doc = pymupdf.open(stream=zf.read(name), filetype="pdf")
                assert pdf_doc.page_count == 1
                pdf_doc.close()

        # 7. Thử lại file lỗi (retry)
        with patch(
            "app.workers.batch_tasks.process_batch_item_task.apply_async",
            side_effect=lambda *a, **kw: SimpleNamespace(id=str(uuid.uuid4())),
        ):
            retry_res = client.post(f"/api/v1/batch/{batch_id}/retry", headers=headers_a)
            assert retry_res.status_code == 200
            assert retry_res.json()["data"]["status"] == "queued"

        # Xác nhận list batches chỉ trả về batch của A
        list_b = client.get("/api/v1/batch", headers=headers_b).json()["data"]
        assert list_b == []

        # 8. Hủy & Xóa batch
        cancel_res = client.post(f"/api/v1/batch/{batch_id}/cancel", headers=headers_a)
        assert cancel_res.status_code == 200
        del_res = client.delete(f"/api/v1/batch/{batch_id}", headers=headers_a)
        assert del_res.status_code == 200
        assert client.get(f"/api/v1/batch/{batch_id}", headers=headers_a).status_code == 404
    finally:
        app.dependency_overrides.pop(get_storage, None)
