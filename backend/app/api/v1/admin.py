from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.api.v1.deps import get_client_ip, require_admin
from app.api.v1.pdf import get_storage
from app.core.database import get_db
from app.core.rate_limit import rate_limit_dependency
from app.models.user import User
from app.schemas.admin import (
    AdminAuditLogItem,
    AdminDashboardResponse,
    AdminJobItem,
    AdminSettingsResponse,
    AdminSettingsUpdateRequest,
    AdminStorageResponse,
    AdminSystemHealthResponse,
    AdminToolItem,
    AdminToolUpdateRequest,
    AdminUserDetailResponse,
    AdminUserItem,
    AdminUserUpdateRequest,
)
from app.schemas.common import ApiResponse
from app.services.admin_service import AdminService
from app.services.storage_service import ObjectStorageBackend

router = APIRouter(
    prefix="/admin",
    tags=["Quản trị hệ thống (Admin)"],
    dependencies=[Depends(require_admin), Depends(rate_limit_dependency("admin"))],
)


def get_admin_service(
    db: Session = Depends(get_db),
    storage: ObjectStorageBackend = Depends(get_storage),
) -> AdminService:
    return AdminService(db=db, storage=storage)


@router.get("/dashboard", response_model=ApiResponse[AdminDashboardResponse])
def admin_dashboard(service: AdminService = Depends(get_admin_service)) -> ApiResponse[AdminDashboardResponse]:
    return ApiResponse(success=True, data=service.get_dashboard())


@router.get("/users", response_model=ApiResponse[list[AdminUserItem]])
def admin_list_users(
    search: Optional[str] = Query(default=None),
    role: Optional[str] = Query(default=None),
    is_active: Optional[bool] = Query(default=None),
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[list[AdminUserItem]]:
    return ApiResponse(
        success=True,
        data=service.list_users(search=search, role=role, is_active=is_active),
    )


@router.get("/users/{user_id}", response_model=ApiResponse[AdminUserDetailResponse])
def admin_get_user_detail(
    user_id: uuid.UUID,
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[AdminUserDetailResponse]:
    return ApiResponse(success=True, data=service.get_user_detail(user_id))


@router.patch("/users/{user_id}", response_model=ApiResponse[AdminUserItem])
def admin_update_user(
    user_id: uuid.UUID,
    payload: AdminUserUpdateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[AdminUserItem]:
    data = service.update_user(
        actor=admin_user,
        target_user_id=user_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return ApiResponse(success=True, message="Đã cập nhật tài khoản thành công.", data=data)


@router.get("/tools", response_model=ApiResponse[list[AdminToolItem]])
def admin_list_tools(service: AdminService = Depends(get_admin_service)) -> ApiResponse[list[AdminToolItem]]:
    return ApiResponse(success=True, data=service.list_tools())


@router.patch("/tools/{tool_id}", response_model=ApiResponse[AdminToolItem])
def admin_update_tool(
    tool_id: uuid.UUID,
    payload: AdminToolUpdateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[AdminToolItem]:
    data = service.update_tool(
        actor=admin_user,
        tool_id=tool_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return ApiResponse(success=True, message="Đã cập nhật cấu hình công cụ.", data=data)


@router.get("/jobs", response_model=ApiResponse[list[AdminJobItem]])
def admin_list_jobs(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    tool_slug: Optional[str] = Query(default=None),
    user_id: Optional[uuid.UUID] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[list[AdminJobItem]]:
    return ApiResponse(
        success=True,
        data=service.list_jobs(
            status_filter=status_filter,
            tool_slug=tool_slug,
            user_id=user_id,
            limit=limit,
        ),
    )


@router.post("/jobs/{job_id}/cancel", response_model=ApiResponse[AdminJobItem])
def admin_cancel_job(
    job_id: uuid.UUID,
    request: Request,
    admin_user: User = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[AdminJobItem]:
    data = service.cancel_job(actor=admin_user, job_id=job_id, ip_address=get_client_ip(request))
    return ApiResponse(success=True, message="Đã hủy công việc.", data=data)


@router.post("/jobs/{job_id}/retry", response_model=ApiResponse[AdminJobItem])
def admin_retry_job(
    job_id: uuid.UUID,
    request: Request,
    admin_user: User = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[AdminJobItem]:
    data = service.retry_job(actor=admin_user, job_id=job_id, ip_address=get_client_ip(request))
    return ApiResponse(success=True, message="Đã đưa công việc vào hàng đợi thử lại.", data=data)


@router.get("/storage", response_model=ApiResponse[AdminStorageResponse])
def admin_storage_stats(
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[AdminStorageResponse]:
    return ApiResponse(success=True, data=service.get_storage_stats())


@router.post("/storage/cleanup", response_model=ApiResponse[dict[str, int]])
def admin_storage_cleanup(
    request: Request,
    admin_user: User = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[dict[str, int]]:
    summary = service.run_controlled_cleanup(
        actor=admin_user, ip_address=get_client_ip(request)
    )
    return ApiResponse(success=True, message="Đã hoàn tất dọn dẹp tệp hết hạn.", data=summary)


@router.get("/settings", response_model=ApiResponse[AdminSettingsResponse])
def admin_get_settings(
    request: Request,
    admin_user: User = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[AdminSettingsResponse]:
    service.record_audit(
        actor=admin_user,
        action="admin_sensitive_settings_viewed",
        resource_type="settings",
        ip_address=get_client_ip(request),
    )
    service.db.commit()
    return ApiResponse(success=True, data=service.get_runtime_settings())


@router.patch("/settings", response_model=ApiResponse[AdminSettingsResponse])
def admin_update_settings(
    payload: AdminSettingsUpdateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[AdminSettingsResponse]:
    data = service.update_runtime_settings(
        actor=admin_user, payload=payload, ip_address=get_client_ip(request)
    )
    return ApiResponse(success=True, message="Đã lưu cấu hình hệ thống.", data=data)


@router.get("/audit-logs", response_model=ApiResponse[list[AdminAuditLogItem]])
def admin_audit_logs(
    action: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=300),
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[list[AdminAuditLogItem]]:
    return ApiResponse(
        success=True,
        data=service.list_audit_logs(action=action, search=search, limit=limit),
    )


@router.get("/system-health", response_model=ApiResponse[AdminSystemHealthResponse])
def admin_system_health(
    service: AdminService = Depends(get_admin_service),
) -> ApiResponse[AdminSystemHealthResponse]:
    return ApiResponse(success=True, data=service.get_system_health())
