from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any, Optional

from fastapi import status
from sqlalchemy import desc, func, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import check_database_health
from app.core.exceptions import AppException
from app.core.redis_client import get_redis_manager
from app.core.security import utc_now
from app.models.ai import AIMessage
from app.models.billing_admin import AuditLog, SystemSetting
from app.models.file import StoredFile
from app.models.processing import Batch, ProcessingJob
from app.models.tool import Tool, ToolCategory
from app.models.user import Role, User, UserRole
from app.schemas.admin import (
    AdminAuditLogItem,
    AdminDashboardResponse,
    AdminHealthComponent,
    AdminJobItem,
    AdminSettingsResponse,
    AdminSettingsUpdateRequest,
    AdminStorageDailyStat,
    AdminStorageResponse,
    AdminSystemHealthResponse,
    AdminToolItem,
    AdminToolUpdateRequest,
    AdminUserDetailResponse,
    AdminUserItem,
    AdminUserUpdateRequest,
)
from app.services.antivirus_service import AntivirusService
from app.services.batch_service import sync_batch_aggregates
from app.services.storage_service import ObjectStorageBackend, get_storage_backend
from app.services.tool_catalog_service import ToolCatalogService
from app.services.ttl_cleanup_service import TTLCleanupService

_SYSTEM_SETTINGS_KEY = "platform_runtime_settings"


def _mask_secret(raw: str) -> str:
    val = (raw or "").strip()
    if not val:
        return "Chưa cấu hình"
    if len(val) <= 8:
        return "*" * len(val)
    return f"{val[:4]}...{val[-4:]}"


class AdminService:
    """Nghiệp vụ quản trị hệ thống, RBAC, giám sát tài nguyên và audit log."""

    def __init__(
        self,
        db: Session,
        storage: Optional[ObjectStorageBackend] = None,
    ) -> None:
        self.db = db
        self.storage = storage or get_storage_backend()
        self.settings = get_settings()

    def record_audit(
        self,
        actor: User,
        action: str,
        resource_type: str,
        resource_id: Optional[str] = None,
        ip_address: Optional[str] = None,
        details: Optional[dict[str, Any]] = None,
    ) -> None:
        self.db.add(
            AuditLog(
                actor_user_id=actor.id,
                action=action,
                resource_type=resource_type,
                resource_id=resource_id,
                ip_address=ip_address,
                details_json=details,
            )
        )

    def _inspect_celery_workers(self) -> tuple[str, dict[str, Any]]:
        try:
            from app.workers.celery_app import celery_app

            insp = celery_app.control.inspect(timeout=1.2)
            ping_res = insp.ping() or {}
            if not ping_res:
                return "unavailable", {"workers": 0, "active_tasks": 0}
            active = insp.active() or {}
            reserved = insp.reserved() or {}
            active_count = sum(len(v) for v in active.values())
            reserved_count = sum(len(v) for v in reserved.values())
            return "ok", {
                "workers": len(ping_res),
                "worker_names": list(ping_res.keys()),
                "active_tasks": active_count,
                "reserved_tasks": reserved_count,
            }
        except Exception:
            return "unavailable", {"workers": 0, "active_tasks": 0}

    def get_dashboard(self) -> AdminDashboardResponse:
        now = utc_now()
        seven_days_ago = now - timedelta(days=7)

        total_users = int(
            self.db.scalar(select(func.count(User.id)).where(User.deleted_at.is_(None))) or 0
        )
        new_users_7d = int(
            self.db.scalar(
                select(func.count(User.id)).where(
                    User.deleted_at.is_(None),
                    User.created_at >= seven_days_ago,
                )
            )
            or 0
        )
        total_files = int(
            self.db.scalar(select(func.count(StoredFile.id)).where(StoredFile.deleted_at.is_(None)))
            or 0
        )
        total_storage_bytes = int(
            self.db.scalar(
                select(func.coalesce(func.sum(StoredFile.size_bytes), 0)).where(
                    StoredFile.deleted_at.is_(None)
                )
            )
            or 0
        )
        total_jobs = int(self.db.scalar(select(func.count(ProcessingJob.id))) or 0)
        completed_jobs = int(
            self.db.scalar(
                select(func.count(ProcessingJob.id)).where(
                    func.lower(ProcessingJob.status) == "completed"
                )
            )
            or 0
        )
        failed_jobs = int(
            self.db.scalar(
                select(func.count(ProcessingJob.id)).where(
                    func.lower(ProcessingJob.status) == "failed"
                )
            )
            or 0
        )
        ai_usage_count = int(
            self.db.scalar(
                select(func.count(AIMessage.id)).where(AIMessage.role == "assistant")
            )
            or 0
        )
        active_batches = int(
            self.db.scalar(
                select(func.count(Batch.id)).where(
                    Batch.deleted_at.is_(None),
                    func.lower(Batch.status).in_(["queued", "processing"]),
                )
            )
            or 0
        )

        db_ok, _ = check_database_health(self.db)
        redis_ok, _ = get_redis_manager().ping()
        worker_status, _ = self._inspect_celery_workers()
        minio_stats = self.storage.get_bucket_stats(self.settings.s3_bucket_name)

        return AdminDashboardResponse(
            total_users=total_users,
            new_users_7d=new_users_7d,
            total_files=total_files,
            total_storage_bytes=total_storage_bytes,
            total_jobs=total_jobs,
            completed_jobs=completed_jobs,
            failed_jobs=failed_jobs,
            ai_usage_count=ai_usage_count,
            active_batches=active_batches,
            worker_status=worker_status,
            database_status="ok" if db_ok else "error",
            redis_status="ok" if redis_ok else "error",
            minio_object_count=minio_stats["object_count"],
            minio_total_bytes=minio_stats["total_bytes"],
        )

    def list_users(
        self,
        search: Optional[str] = None,
        role: Optional[str] = None,
        is_active: Optional[bool] = None,
    ) -> list[AdminUserItem]:
        stmt = select(User).where(User.deleted_at.is_(None)).order_by(desc(User.created_at))
        if is_active is not None:
            stmt = stmt.where(User.is_active.is_(is_active))
        users = list(self.db.scalars(stmt).all())

        items: list[AdminUserItem] = []
        search_low = (search or "").strip().lower()
        role_filter = (role or "").strip().lower()

        for u in users:
            roles = [ur.role.name for ur in u.user_roles if ur.role is not None] or ["member"]
            if search_low and (
                search_low not in u.email.lower() and search_low not in u.full_name.lower()
            ):
                continue
            if role_filter and role_filter not in roles:
                continue

            total_jobs = int(
                self.db.scalar(
                    select(func.count(ProcessingJob.id)).where(ProcessingJob.owner_user_id == u.id)
                )
                or 0
            )
            storage_used = int(
                self.db.scalar(
                    select(func.coalesce(func.sum(StoredFile.size_bytes), 0)).where(
                        StoredFile.owner_user_id == u.id,
                        StoredFile.deleted_at.is_(None),
                    )
                )
                or 0
            )
            items.append(
                AdminUserItem(
                    id=u.id,
                    email=u.email,
                    full_name=u.full_name,
                    roles=roles,
                    is_active=u.is_active,
                    is_verified=u.is_verified,
                    created_at=u.created_at,
                    last_login_at=u.last_login_at,
                    total_jobs=total_jobs,
                    storage_used_bytes=storage_used,
                )
            )
        return items

    def get_user_detail(self, user_id: uuid.UUID) -> AdminUserDetailResponse:
        user = self.db.scalar(
            select(User).where(User.id == user_id, User.deleted_at.is_(None))
        )
        if user is None:
            raise AppException(
                message="Không tìm thấy người dùng.",
                code="USER_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        roles = [ur.role.name for ur in user.user_roles if ur.role is not None] or ["member"]
        total_jobs = int(
            self.db.scalar(
                select(func.count(ProcessingJob.id)).where(ProcessingJob.owner_user_id == user.id)
            )
            or 0
        )
        storage_used = int(
            self.db.scalar(
                select(func.coalesce(func.sum(StoredFile.size_bytes), 0)).where(
                    StoredFile.owner_user_id == user.id,
                    StoredFile.deleted_at.is_(None),
                )
            )
            or 0
        )
        jobs = list(
            self.db.scalars(
                select(ProcessingJob)
                .where(ProcessingJob.owner_user_id == user.id)
                .order_by(desc(ProcessingJob.created_at))
                .limit(20)
            ).all()
        )
        recent_jobs = []
        for j in jobs:
            tool = self.db.scalar(select(Tool).where(Tool.id == j.tool_id))
            recent_jobs.append(
                {
                    "id": str(j.id),
                    "tool_slug": tool.slug if tool else "",
                    "status": j.status,
                    "created_at": j.created_at.isoformat(),
                }
            )
        audits = list(
            self.db.scalars(
                select(AuditLog)
                .where(AuditLog.actor_user_id == user.id)
                .order_by(desc(AuditLog.created_at))
                .limit(20)
            ).all()
        )
        recent_audits = [
            {
                "id": str(a.id),
                "action": a.action,
                "resource_type": a.resource_type,
                "created_at": a.created_at.isoformat(),
            }
            for a in audits
        ]
        return AdminUserDetailResponse(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            roles=roles,
            is_active=user.is_active,
            is_verified=user.is_verified,
            created_at=user.created_at,
            last_login_at=user.last_login_at,
            total_jobs=total_jobs,
            storage_used_bytes=storage_used,
            recent_jobs=recent_jobs,
            recent_audits=recent_audits,
        )

    def _active_admin_ids(self) -> set[uuid.UUID]:
        admin_role = self.db.scalar(select(Role).where(Role.name == "admin"))
        if admin_role is None:
            return set()
        rows = self.db.scalars(
            select(User.id)
            .join(UserRole, UserRole.user_id == User.id)
            .where(
                UserRole.role_id == admin_role.id,
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        ).all()
        return set(rows)

    def update_user(
        self,
        actor: User,
        target_user_id: uuid.UUID,
        payload: AdminUserUpdateRequest,
        ip_address: Optional[str] = None,
    ) -> AdminUserItem:
        target = self.db.scalar(
            select(User).where(User.id == target_user_id, User.deleted_at.is_(None))
        )
        if target is None:
            raise AppException(
                message="Không tìm thấy tài khoản người dùng.",
                code="USER_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        active_admins = self._active_admin_ids()

        if payload.is_active is False:
            if target.id == actor.id:
                raise AppException(
                    message="Quản trị viên không được tự khóa tài khoản của chính mình.",
                    code="CANNOT_LOCK_SELF",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            if target.id in active_admins and len(active_admins) <= 1:
                raise AppException(
                    message="Không thể khóa tài khoản quản trị cuối cùng trong hệ thống.",
                    code="CANNOT_DISABLE_LAST_ADMIN",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )

        if payload.role is not None and payload.role != "admin":
            if target.id in active_admins and len(active_admins) <= 1:
                raise AppException(
                    message="Không thể hạ quyền tài khoản quản trị cuối cùng trong hệ thống.",
                    code="CANNOT_DEMOTE_LAST_ADMIN",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )

        changes: dict[str, Any] = {}
        if payload.is_active is not None and payload.is_active != target.is_active:
            target.is_active = payload.is_active
            if not payload.is_active:
                target.token_version += 1
            changes["is_active"] = payload.is_active
            self.record_audit(
                actor=actor,
                action="admin_user_locked" if not payload.is_active else "admin_user_unlocked",
                resource_type="user",
                resource_id=str(target.id),
                ip_address=ip_address,
                details={"target_email": target.email},
            )

        if payload.is_verified is not None and payload.is_verified != target.is_verified:
            target.is_verified = payload.is_verified
            target.verified_at = utc_now() if payload.is_verified else None
            changes["is_verified"] = payload.is_verified

        if payload.role is not None:
            role_obj = self.db.scalar(select(Role).where(Role.name == payload.role))
            if role_obj is None:
                role_obj = Role(name=payload.role, description=f"Vai trò {payload.role}")
                self.db.add(role_obj)
                self.db.flush()
            # Cập nhật vai trò sạch sẽ
            for ur in list(target.user_roles):
                self.db.delete(ur)
            self.db.flush()
            self.db.add(UserRole(user_id=target.id, role_id=role_obj.id))
            target.token_version += 1
            changes["role"] = payload.role
            self.record_audit(
                actor=actor,
                action="admin_role_changed",
                resource_type="user",
                resource_id=str(target.id),
                ip_address=ip_address,
                details={"target_email": target.email, "new_role": payload.role},
            )

        self.db.commit()
        self.db.refresh(target)
        detail = self.get_user_detail(target.id)
        return AdminUserItem(**detail.model_dump(exclude={"recent_jobs", "recent_audits"}))

    def list_tools(self) -> list[AdminToolItem]:
        tools = ToolCatalogService().sync_to_db(self.db)
        items: list[AdminToolItem] = []
        for t in tools:
            cat = self.db.scalar(select(ToolCategory).where(ToolCategory.id == t.category_id))
            usage_count = int(
                self.db.scalar(
                    select(func.count(ProcessingJob.id)).where(ProcessingJob.tool_id == t.id)
                )
                or 0
            )
            items.append(
                AdminToolItem(
                    id=t.id,
                    tool_number=t.tool_number,
                    slug=t.slug,
                    name=t.name,
                    description=t.description,
                    category_name=cat.name if cat else "",
                    status=t.status,
                    is_guest_allowed=t.is_guest_allowed,
                    max_file_size_mb=t.max_file_size_mb,
                    is_popular=t.is_popular,
                    usage_count=usage_count,
                )
            )
        return items

    def update_tool(
        self,
        actor: User,
        tool_id: uuid.UUID,
        payload: AdminToolUpdateRequest,
        ip_address: Optional[str] = None,
    ) -> AdminToolItem:
        tool = self.db.scalar(select(Tool).where(Tool.id == tool_id))
        if tool is None:
            raise AppException(
                message="Không tìm thấy công cụ.",
                code="TOOL_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        updates = payload.model_dump(exclude_unset=True)
        for field_name, val in updates.items():
            setattr(tool, field_name, val)

        self.record_audit(
            actor=actor,
            action="admin_tool_updated",
            resource_type="tool",
            resource_id=str(tool.id),
            ip_address=ip_address,
            details={"slug": tool.slug, "changes": updates},
        )
        self.db.commit()
        cat = self.db.scalar(select(ToolCategory).where(ToolCategory.id == tool.category_id))
        usage_count = int(
            self.db.scalar(
                select(func.count(ProcessingJob.id)).where(ProcessingJob.tool_id == tool.id)
            )
            or 0
        )
        return AdminToolItem(
            id=tool.id,
            tool_number=tool.tool_number,
            slug=tool.slug,
            name=tool.name,
            description=tool.description,
            category_name=cat.name if cat else "",
            status=tool.status,
            is_guest_allowed=tool.is_guest_allowed,
            max_file_size_mb=tool.max_file_size_mb,
            is_popular=tool.is_popular,
            usage_count=usage_count,
        )

    def list_jobs(
        self,
        status_filter: Optional[str] = None,
        tool_slug: Optional[str] = None,
        user_id: Optional[uuid.UUID] = None,
        limit: int = 50,
    ) -> list[AdminJobItem]:
        stmt = select(ProcessingJob).order_by(desc(ProcessingJob.created_at)).limit(limit)
        if status_filter:
            stmt = stmt.where(func.lower(ProcessingJob.status) == status_filter.strip().lower())
        if user_id:
            stmt = stmt.where(ProcessingJob.owner_user_id == user_id)

        jobs = list(self.db.scalars(stmt).all())
        results: list[AdminJobItem] = []
        slug_filter = (tool_slug or "").strip().lower()

        for j in jobs:
            tool = self.db.scalar(select(Tool).where(Tool.id == j.tool_id))
            t_slug = tool.slug if tool else ""
            if slug_filter and slug_filter != t_slug.lower():
                continue
            owner_label = "Khách vãng lai"
            if j.owner_user_id:
                u = self.db.scalar(select(User).where(User.id == j.owner_user_id))
                owner_label = u.email if u else str(j.owner_user_id)
            elif j.guest_session_id:
                owner_label = f"Khách ({str(j.guest_session_id)[:8]})"

            sf = (
                self.db.scalar(select(StoredFile).where(StoredFile.id == j.source_file_id))
                if j.source_file_id
                else None
            )
            dur = None
            if j.started_at and j.completed_at:
                dur = round((j.completed_at - j.started_at).total_seconds(), 2)
            results.append(
                AdminJobItem(
                    id=j.id,
                    tool_slug=t_slug,
                    status=j.status,
                    progress_percent=j.progress_percent,
                    owner_label=owner_label,
                    source_filename=sf.original_filename if sf else None,
                    error_message=j.error_message,
                    duration_seconds=dur,
                    created_at=j.created_at,
                    started_at=j.started_at,
                    completed_at=j.completed_at,
                )
            )
        return results

    def cancel_job(
        self, actor: User, job_id: uuid.UUID, ip_address: Optional[str] = None
    ) -> AdminJobItem:
        job = self.db.scalar(select(ProcessingJob).where(ProcessingJob.id == job_id))
        if job is None:
            raise AppException("Không tìm thấy job.", "JOB_NOT_FOUND", status.HTTP_404_NOT_FOUND)
        if job.status.lower() not in {"pending", "queued", "processing"}:
            raise AppException(
                "Chỉ có thể hủy job đang chờ hoặc đang xử lý.",
                "JOB_NOT_CANCELLABLE",
                status.HTTP_400_BAD_REQUEST,
            )
        if job.celery_task_id:
            try:
                from app.workers.celery_app import celery_app

                celery_app.control.revoke(job.celery_task_id, terminate=True)
            except Exception:
                pass
        job.status = "cancelled"
        job.completed_at = utc_now()
        if job.batch_id:
            sync_batch_aggregates(self.db, job.batch_id)
        self.record_audit(
            actor=actor,
            action="admin_job_cancelled",
            resource_type="job",
            resource_id=str(job.id),
            ip_address=ip_address,
        )
        self.db.commit()
        return self.list_jobs(limit=200)[0] if False else self._job_to_item(job)

    def retry_job(
        self, actor: User, job_id: uuid.UUID, ip_address: Optional[str] = None
    ) -> AdminJobItem:
        job = self.db.scalar(select(ProcessingJob).where(ProcessingJob.id == job_id))
        if job is None:
            raise AppException("Không tìm thấy job.", "JOB_NOT_FOUND", status.HTTP_404_NOT_FOUND)
        if job.status.lower() != "failed":
            raise AppException(
                "Chỉ có thể thử lại job đang ở trạng thái thất bại (failed).",
                "JOB_NOT_RETRYABLE",
                status.HTTP_400_BAD_REQUEST,
            )
        job.status = "queued"
        job.progress_percent = 0
        job.error_message = None
        job.completed_at = None
        job.retry_count += 1
        if job.batch_id:
            sync_batch_aggregates(self.db, job.batch_id)
        self.record_audit(
            actor=actor,
            action="admin_job_retried",
            resource_type="job",
            resource_id=str(job.id),
            ip_address=ip_address,
        )
        self.db.commit()
        try:
            from app.workers.batch_tasks import process_batch_item_task

            process_batch_item_task.apply_async(args=[str(job.id)])
        except Exception:
            pass
        return self._job_to_item(job)

    def _job_to_item(self, j: ProcessingJob) -> AdminJobItem:
        tool = self.db.scalar(select(Tool).where(Tool.id == j.tool_id))
        owner_label = "Khách vãng lai"
        if j.owner_user_id:
            u = self.db.scalar(select(User).where(User.id == j.owner_user_id))
            owner_label = u.email if u else str(j.owner_user_id)
        sf = (
            self.db.scalar(select(StoredFile).where(StoredFile.id == j.source_file_id))
            if j.source_file_id
            else None
        )
        dur = (
            round((j.completed_at - j.started_at).total_seconds(), 2)
            if j.started_at and j.completed_at
            else None
        )
        return AdminJobItem(
            id=j.id,
            tool_slug=tool.slug if tool else "",
            status=j.status,
            progress_percent=j.progress_percent,
            owner_label=owner_label,
            source_filename=sf.original_filename if sf else None,
            error_message=j.error_message,
            duration_seconds=dur,
            created_at=j.created_at,
            started_at=j.started_at,
            completed_at=j.completed_at,
        )

    def get_storage_stats(self) -> AdminStorageResponse:
        now = utc_now()
        active_files = list(
            self.db.scalars(select(StoredFile).where(StoredFile.deleted_at.is_(None))).all()
        )
        total_bytes = sum(f.size_bytes for f in active_files)
        source_bytes = sum(
            f.size_bytes for f in active_files if f.storage_key.startswith("uploads/")
        )
        output_bytes = sum(
            f.size_bytes for f in active_files if f.storage_key.startswith("outputs/")
        )
        expired_count = sum(
            1
            for f in active_files
            if (f.expires_at if f.expires_at.tzinfo else f.expires_at.replace(tzinfo=now.tzinfo))
            <= now
        )
        pending_del = sum(1 for f in active_files if f.deletion_status == "pending_deletion")
        failed_del = sum(1 for f in active_files if f.deletion_status == "delete_failed")

        daily_map: dict[str, list[int]] = {}
        for f in active_files:
            day = f.created_at.strftime("%Y-%m-%d")
            cur = daily_map.setdefault(day, [0, 0])
            cur[0] += 1
            cur[1] += f.size_bytes
        daily_stats = [
            AdminStorageDailyStat(date=d, file_count=vals[0], total_bytes=vals[1])
            for d, vals in sorted(daily_map.items())[-14:]
        ]

        minio_stats = self.storage.get_bucket_stats(self.settings.s3_bucket_name)
        return AdminStorageResponse(
            total_storage_bytes=total_bytes,
            source_files_bytes=source_bytes,
            output_files_bytes=output_bytes,
            active_files_count=len(active_files),
            expired_files_count=expired_count,
            pending_deletion_count=pending_del,
            failed_deletion_count=failed_del,
            minio_object_count=minio_stats["object_count"],
            minio_total_bytes=minio_stats["total_bytes"],
            minio_status="ok" if minio_stats["object_count"] >= 0 else "unavailable",
            daily_stats=daily_stats,
        )

    def run_controlled_cleanup(
        self, actor: User, ip_address: Optional[str] = None
    ) -> dict[str, int]:
        summary = TTLCleanupService(db=self.db, storage=self.storage).run_cleanup(
            batch_size=200,
            actor_user_id=actor.id,
            audit_action="admin_storage_cleanup",
        )
        self.record_audit(
            actor=actor,
            action="admin_storage_cleanup_triggered",
            resource_type="storage",
            ip_address=ip_address,
            details=summary,
        )
        self.db.commit()
        return summary

    def get_runtime_settings(self) -> AdminSettingsResponse:
        row = self.db.scalar(
            select(SystemSetting).where(SystemSetting.key == _SYSTEM_SETTINGS_KEY)
        )
        stored = row.value_json if row and isinstance(row.value_json, dict) else {}
        return AdminSettingsResponse(
            max_upload_size_mb=int(stored.get("max_upload_size_mb", self.settings.max_upload_size_mb)),
            batch_max_files=int(stored.get("batch_max_files", self.settings.batch_max_files)),
            guest_file_ttl_hours=int(stored.get("guest_file_ttl_hours", self.settings.guest_file_ttl_hours)),
            member_file_ttl_hours=int(stored.get("member_file_ttl_hours", self.settings.member_file_ttl_hours)),
            batch_task_concurrency=int(stored.get("batch_task_concurrency", self.settings.batch_task_concurrency)),
            ocr_default_lang=str(stored.get("ocr_default_lang", "vie")),
            ocr_default_dpi=int(stored.get("ocr_default_dpi", 250)),
            ai_enabled=bool(stored.get("ai_enabled", bool(self.settings.gemini_api_key.strip()))),
            ai_daily_quota=int(stored.get("ai_daily_quota", 30)),
            maintenance_mode=bool(stored.get("maintenance_mode", self.settings.maintenance_mode)),
            announcement_banner=str(stored.get("announcement_banner", "")),
            gemini_api_key_masked=_mask_secret(self.settings.gemini_api_key),
            smtp_configured=bool(self.settings.smtp_host.strip()),
        )

    def update_runtime_settings(
        self,
        actor: User,
        payload: AdminSettingsUpdateRequest,
        ip_address: Optional[str] = None,
    ) -> AdminSettingsResponse:
        row = self.db.scalar(
            select(SystemSetting).where(SystemSetting.key == _SYSTEM_SETTINGS_KEY)
        )
        current = dict(row.value_json) if row and isinstance(row.value_json, dict) else {}
        prev_max_mb = int(current.get("max_upload_size_mb", self.settings.max_upload_size_mb))
        updates = payload.model_dump(exclude_unset=True)
        current.update(updates)

        if "max_upload_size_mb" in updates:
            new_max_mb = int(updates["max_upload_size_mb"])
            self.db.execute(
                update(Tool)
                .where(Tool.max_file_size_mb.in_([prev_max_mb, 50]))
                .values(max_file_size_mb=new_max_mb)
            )

        if row is None:
            row = SystemSetting(
                key=_SYSTEM_SETTINGS_KEY,
                value_json=current,
                description="Cấu hình vận hành PDF VIỆT PRO (không chứa secret)",
            )
            self.db.add(row)
        else:
            row.value_json = current

        self.record_audit(
            actor=actor,
            action="admin_settings_updated",
            resource_type="settings",
            resource_id=_SYSTEM_SETTINGS_KEY,
            ip_address=ip_address,
            details={"updated_keys": list(updates.keys()), "values": updates},
        )
        self.db.commit()
        return self.get_runtime_settings()

    def list_audit_logs(
        self,
        action: Optional[str] = None,
        search: Optional[str] = None,
        limit: int = 100,
    ) -> list[AdminAuditLogItem]:
        stmt = select(AuditLog).order_by(desc(AuditLog.created_at)).limit(limit)
        if action:
            stmt = stmt.where(AuditLog.action == action.strip())
        rows = list(self.db.scalars(stmt).all())
        search_low = (search or "").strip().lower()

        out: list[AdminAuditLogItem] = []
        for r in rows:
            actor_email = None
            if r.actor_user_id:
                u = self.db.scalar(select(User).where(User.id == r.actor_user_id))
                actor_email = u.email if u else None
            if search_low:
                haystack = " ".join(
                    filter(
                        None,
                        [
                            r.action,
                            r.resource_type,
                            r.resource_id,
                            r.ip_address,
                            actor_email,
                        ],
                    )
                ).lower()
                if search_low not in haystack:
                    continue
            out.append(
                AdminAuditLogItem(
                    id=r.id,
                    actor_user_id=r.actor_user_id,
                    actor_email=actor_email,
                    action=r.action,
                    resource_type=r.resource_type,
                    resource_id=r.resource_id,
                    ip_address=r.ip_address,
                    details=r.details_json,
                    created_at=r.created_at,
                )
            )
        return out

    def get_system_health(self) -> AdminSystemHealthResponse:
        cpu_pct: Optional[float] = None
        mem_pct: Optional[float] = None
        mem_used_mb: Optional[float] = None
        mem_total_mb: Optional[float] = None
        disk_pct: Optional[float] = None
        disk_free_gb: Optional[float] = None
        host_ok = False

        try:
            import psutil

            cpu_pct = float(psutil.cpu_percent(interval=0.1))
            vm = psutil.virtual_memory()
            mem_pct = float(vm.percent)
            mem_used_mb = round(vm.used / (1024 * 1024), 1)
            mem_total_mb = round(vm.total / (1024 * 1024), 1)
            dk = psutil.disk_usage("/")
            disk_pct = float(dk.percent)
            disk_free_gb = round(dk.free / (1024 * 1024 * 1024), 2)
            host_ok = True
        except Exception:
            host_ok = False

        db_ok, db_detail = check_database_health(self.db)
        redis_ok, redis_detail = get_redis_manager().ping()
        minio_stats = self.storage.get_bucket_stats(self.settings.s3_bucket_name)
        av_ok, av_detail = AntivirusService().ping()
        worker_status, worker_metrics = self._inspect_celery_workers()

        pending_q = int(
            self.db.scalar(
                select(func.count(ProcessingJob.id)).where(
                    func.lower(ProcessingJob.status).in_(["pending", "queued", "processing"])
                )
            )
            or 0
        )

        import shutil

        ocr_ready = bool(shutil.which("tesseract"))
        ai_ready = bool(self.settings.gemini_api_key.strip())

        components = [
            AdminHealthComponent(
                name="PostgreSQL",
                status="ok" if db_ok else "error",
                detail=db_detail,
            ),
            AdminHealthComponent(
                name="Redis",
                status="ok" if redis_ok else "error",
                detail=redis_detail,
            ),
            AdminHealthComponent(
                name="MinIO Object Storage",
                status="ok",
                detail=f"{minio_stats['object_count']} đối tượng ({minio_stats['total_bytes']} bytes)",
                metrics=minio_stats,
            ),
            AdminHealthComponent(
                name="ClamAV Antivirus",
                status="ok" if av_ok else ("disabled" if not self.settings.clamav_enabled else "error"),
                detail=av_detail,
            ),
            AdminHealthComponent(
                name="Celery Workers & Hàng đợi",
                status=worker_status,
                detail=(
                    f"{worker_metrics['workers']} worker hoạt động"
                    if worker_status == "ok"
                    else "Chưa kết nối được Celery worker hoặc đang chạy chế độ không đồng bộ ngoài worker"
                ),
                metrics={**worker_metrics, "db_in_flight_jobs": pending_q},
            ),
            AdminHealthComponent(
                name="OCR Engine (Tesseract)",
                status="ok" if ocr_ready else "unavailable",
                detail="Tesseract sẵn sàng" if ocr_ready else "Không tìm thấy binary tesseract trên host",
            ),
            AdminHealthComponent(
                name="AI Service (Gemini)",
                status="ok" if ai_ready else "unconfigured",
                detail=(
                    f"Model {self.settings.gemini_model_chat}"
                    if ai_ready
                    else "Chưa cấu hình GEMINI_API_KEY"
                ),
            ),
        ]

        return AdminSystemHealthResponse(
            timestamp_utc=utc_now(),
            host_metrics_available=host_ok,
            cpu_percent=cpu_pct,
            memory_percent=mem_pct,
            memory_used_mb=mem_used_mb,
            memory_total_mb=mem_total_mb,
            disk_percent=disk_pct,
            disk_free_gb=disk_free_gb,
            components=components,
        )
