from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class PdfProcessResultResponse(BaseModel):
    job_id: uuid.UUID
    tool_slug: str
    tool_name: str
    status: str
    input_filename: str
    output_file_id: uuid.UUID
    output_filename: str
    output_mime_type: str
    input_size_bytes: int
    output_size_bytes: int
    size_reduction_percent: float
    size_reduced: bool
    input_page_count: Optional[int] = None
    output_page_count: Optional[int] = None
    download_url: str
    message: str
    details: dict = {}
    created_at: datetime


class HistoryItemResponse(BaseModel):
    id: uuid.UUID
    job_id: Optional[uuid.UUID]
    tool_slug: str
    action_summary: str
    status: str
    output_file_id: Optional[uuid.UUID] = None
    output_filename: Optional[str] = None
    download_url: Optional[str] = None
    created_at: datetime
