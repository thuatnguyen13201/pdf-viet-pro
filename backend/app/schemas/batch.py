from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, Field


class BatchItemResponse(BaseModel):
    job_id: uuid.UUID
    source_file_id: Optional[uuid.UUID] = None
    source_filename: str
    input_size_bytes: int = 0
    status: str
    progress_percent: int
    retry_count: int = 0
    error_message: Optional[str] = None
    output_file_id: Optional[uuid.UUID] = None
    output_filename: Optional[str] = None
    output_size_bytes: Optional[int] = None
    download_url: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


class BatchProgressResponse(BaseModel):
    batch_id: uuid.UUID
    status: str
    total_files: int
    pending: int
    queued: int
    processing: int
    completed: int
    failed: int
    cancelled: int
    expired: int
    overall_progress_percent: int
    is_finished: bool


class BatchDetailResponse(BaseModel):
    id: uuid.UUID
    tool_slug: str
    status: str
    options: dict[str, Any] = Field(default_factory=dict)
    total_files: int
    completed_files: int
    failed_files: int
    cancelled_files: int
    overall_progress_percent: int
    created_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    expires_at: datetime
    zip_download_url: Optional[str] = None
    items: list[BatchItemResponse] = Field(default_factory=list)


class BatchSummaryResponse(BaseModel):
    id: uuid.UUID
    tool_slug: str
    status: str
    total_files: int
    completed_files: int
    failed_files: int
    cancelled_files: int
    overall_progress_percent: int
    created_at: datetime
    completed_at: Optional[datetime] = None
    expires_at: datetime


class BatchResultFileResponse(BaseModel):
    job_id: uuid.UUID
    source_filename: str
    output_file_id: uuid.UUID
    output_filename: str
    output_size_bytes: int
    download_url: str
    expires_at: datetime
