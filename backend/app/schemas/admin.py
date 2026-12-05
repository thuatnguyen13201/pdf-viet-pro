from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, Field


class AdminDashboardResponse(BaseModel):
    total_users: int
    new_users_7d: int
    total_files: int
    total_storage_bytes: int
    total_jobs: int
    completed_jobs: int
    failed_jobs: int
    ai_usage_count: int
    active_batches: int
    worker_status: str
    database_status: str
    redis_status: str
    minio_object_count: int
    minio_total_bytes: int


class AdminUserItem(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    roles: list[str]
    is_active: bool
    is_verified: bool
    created_at: datetime
    last_login_at: Optional[datetime] = None
    total_jobs: int
    storage_used_bytes: int


class AdminUserDetailResponse(AdminUserItem):
    recent_jobs: list[dict[str, Any]] = Field(default_factory=list)
    recent_audits: list[dict[str, Any]] = Field(default_factory=list)


class AdminUserUpdateRequest(BaseModel):
    is_active: Optional[bool] = None
    is_verified: Optional[bool] = None
    role: Optional[str] = Field(default=None, pattern="^(member|admin|moderator)$")


class AdminToolItem(BaseModel):
    id: uuid.UUID
    tool_number: int
    slug: str
    name: str
    description: str
    category_name: str
    status: str
    is_guest_allowed: bool
    max_file_size_mb: int
    is_popular: bool
    usage_count: int


class AdminToolUpdateRequest(BaseModel):
    status: Optional[str] = Field(default=None, pattern="^(active|maintenance|planned)$")
    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    description: Optional[str] = Field(default=None, min_length=2, max_length=1000)
    max_file_size_mb: Optional[int] = Field(default=None, ge=1, le=500)
    is_guest_allowed: Optional[bool] = None
    is_popular: Optional[bool] = None


class AdminJobItem(BaseModel):
    id: uuid.UUID
    tool_slug: str
    status: str
    progress_percent: int
    owner_label: str
    source_filename: Optional[str] = None
    error_message: Optional[str] = None
    duration_seconds: Optional[float] = None
    created_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


class AdminStorageDailyStat(BaseModel):
    date: str
    file_count: int
    total_bytes: int


class AdminStorageResponse(BaseModel):
    total_storage_bytes: int
    source_files_bytes: int
    output_files_bytes: int
    active_files_count: int
    expired_files_count: int
    pending_deletion_count: int
    failed_deletion_count: int
    minio_object_count: int
    minio_total_bytes: int
    minio_status: str
    daily_stats: list[AdminStorageDailyStat]


class AdminSettingsResponse(BaseModel):
    max_upload_size_mb: int
    batch_max_files: int
    guest_file_ttl_hours: int
    member_file_ttl_hours: int
    batch_task_concurrency: int
    ocr_default_lang: str
    ocr_default_dpi: int
    ai_enabled: bool
    ai_daily_quota: int
    maintenance_mode: bool
    announcement_banner: str
    gemini_api_key_masked: str
    smtp_configured: bool


class AdminSettingsUpdateRequest(BaseModel):
    max_upload_size_mb: Optional[int] = Field(default=None, ge=1, le=500)
    batch_max_files: Optional[int] = Field(default=None, ge=1, le=100)
    guest_file_ttl_hours: Optional[int] = Field(default=None, ge=1, le=720)
    member_file_ttl_hours: Optional[int] = Field(default=None, ge=1, le=2160)
    batch_task_concurrency: Optional[int] = Field(default=None, ge=1, le=16)
    ocr_default_lang: Optional[str] = Field(default=None, min_length=2, max_length=32)
    ocr_default_dpi: Optional[int] = Field(default=None, ge=120, le=350)
    ai_enabled: Optional[bool] = None
    ai_daily_quota: Optional[int] = Field(default=None, ge=1, le=10000)
    maintenance_mode: Optional[bool] = None
    announcement_banner: Optional[str] = Field(default=None, max_length=500)


class AdminAuditLogItem(BaseModel):
    id: uuid.UUID
    actor_user_id: Optional[uuid.UUID] = None
    actor_email: Optional[str] = None
    action: str
    resource_type: str
    resource_id: Optional[str] = None
    ip_address: Optional[str] = None
    details: Optional[dict[str, Any]] = None
    created_at: datetime


class AdminHealthComponent(BaseModel):
    name: str
    status: str
    detail: str
    metrics: dict[str, Any] = Field(default_factory=dict)


class AdminSystemHealthResponse(BaseModel):
    timestamp_utc: datetime
    host_metrics_available: bool
    cpu_percent: Optional[float] = None
    memory_percent: Optional[float] = None
    memory_used_mb: Optional[float] = None
    memory_total_mb: Optional[float] = None
    disk_percent: Optional[float] = None
    disk_free_gb: Optional[float] = None
    components: list[AdminHealthComponent]
