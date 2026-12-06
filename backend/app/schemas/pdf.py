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


class PdfPreviewInfoResponse(BaseModel):
    file_id: uuid.UUID
    filename: str
    size_bytes: int
    page_count: int
    preview_token: str
    preview_url_template: str


class SplitOutputItem(BaseModel):
    file_id: uuid.UUID
    filename: str
    size_bytes: int
    page_count: int
    page_label: str
    download_url: str


class PdfSplitResultResponse(BaseModel):
    job_id: uuid.UUID
    source_file_id: uuid.UUID
    input_filename: str
    input_size_bytes: int
    total_pages: int
    mode: str
    output_files: list[SplitOutputItem]
    zip_file_id: Optional[uuid.UUID] = None
    zip_filename: Optional[str] = None
    zip_size_bytes: Optional[int] = None
    zip_download_url: Optional[str] = None
    message: str
    created_at: datetime


class PageDiffItem(BaseModel):
    page_number: int
    similarity_percent: float
    added_lines: list[str]
    removed_lines: list[str]
    is_changed: bool


class PdfCompareResultResponse(BaseModel):
    job_id: uuid.UUID
    file_a_name: str
    file_b_name: str
    total_pages_a: int
    total_pages_b: int
    overall_similarity_percent: float
    changed_pages_count: int
    page_diffs: list[PageDiffItem]
    report_file_id: uuid.UUID
    report_filename: str
    report_download_url: str
    message: str
    created_at: datetime
