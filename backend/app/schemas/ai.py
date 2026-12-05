from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field


class CitationItem(BaseModel):
    page_number: int = Field(ge=1, description="Số trang trong tài liệu PDF (bắt đầu từ 1).")
    quote_excerpt: str = Field(description="Đoạn trích ngắn làm căn cứ từ trang đó.")
    relevance_score: float = Field(ge=0.0, le=1.0, description="Mức độ liên quan từ 0.0 đến 1.0.")


class GeminiPdfAnalysisResponse(BaseModel):
    """Schema Structured Output bắt buộc cho câu trả lời Gemini trên PDF."""

    answer_markdown: str = Field(
        description="Nội dung trả lời, tóm tắt hoặc bản dịch bằng tiếng Việt rõ ràng, có cấu trúc."
    )
    has_sufficient_info: bool = Field(
        description="True nếu tài liệu chứa đủ thông tin; False nếu tài liệu không đề cập nội dung được hỏi."
    )
    detected_language: str = Field(
        description="Ngôn ngữ chính phát hiện trong tài liệu (ví dụ: vi, en, vi+en)."
    )
    citations: list[CitationItem] = Field(
        default_factory=list,
        description="Danh sách các trang và trích dẫn căn cứ trong tài liệu.",
    )


class PdfAnalyzeApiResult(BaseModel):
    conversation_id: uuid.UUID
    message_id: uuid.UUID
    filename: str
    page_count: int
    task_type: Literal["summary", "qa", "translate_en_vi", "translate_vi_en"]
    model_used: str
    interaction_id: Optional[str] = None
    analysis: GeminiPdfAnalysisResponse
    total_tokens: int = 0
    created_at: datetime


class FollowUpQuestionRequest(BaseModel):
    question: str = Field(min_length=2, max_length=2000)
    user_consent: bool = Field(
        description="Người dùng xác nhận đồng ý gửi dữ liệu tới Gemini API để xử lý."
    )


class PdfTriageResult(BaseModel):
    filename: str
    page_count: int
    is_scanned_pdf: bool
    is_scanned_confidence: float
    has_dense_tables: bool
    has_dense_tables_confidence: float
    contains_sensitive_info: bool
    contains_sensitive_info_confidence: float
    recommended_tools: list[str]
    model_used: str


class ConversationMessageItem(BaseModel):
    id: uuid.UUID
    role: str
    task_type: str
    content: str
    has_sufficient_info: bool
    citations: list[CitationItem]
    created_at: datetime


class ConversationDetailResponse(BaseModel):
    id: uuid.UUID
    title: str
    model_name: str
    created_at: datetime
    messages: list[ConversationMessageItem]
