from __future__ import annotations

import uuid
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from app.api.v1.deps import (
    get_optional_current_user,
    get_optional_guest_session,
    get_user_repo,
)
from app.core.database import get_db
from app.core.rate_limit import rate_limit_dependency
from app.models.user import GuestSession, User
from app.repositories.ai_repo import AIRepository
from app.repositories.user_repo import UserRepository
from app.schemas.ai import (
    ConversationDetailResponse,
    FollowUpQuestionRequest,
    PdfAnalyzeApiResult,
    PdfTriageResult,
)
from app.schemas.common import ApiResponse
from app.services.ai.ai_pdf_service import AIPdfService
from app.services.ai.gemini_provider import GeminiProvider

router = APIRouter(prefix="/ai", tags=["AI PDF (Google Gemini API)"])


def get_gemini_provider() -> GeminiProvider:
    return GeminiProvider()


def get_ai_pdf_service(
    db: Session = Depends(get_db),
    user_repo: UserRepository = Depends(get_user_repo),
    provider: GeminiProvider = Depends(get_gemini_provider),
) -> AIPdfService:
    return AIPdfService(
        ai_repo=AIRepository(db),
        user_repo=user_repo,
        provider=provider,
    )


@router.post(
    "/analyze-pdf",
    response_model=ApiResponse[PdfAnalyzeApiResult],
    dependencies=[Depends(rate_limit_dependency("ai"))],
    summary="Phân tích, tóm tắt, hỏi đáp hoặc dịch tài liệu PDF bằng Gemini API",
)
async def analyze_pdf(
    file: UploadFile = File(..., description="Tệp PDF cần phân tích"),
    task_type: Literal["summary", "qa", "translate_en_vi", "translate_vi_en"] = Form("summary"),
    prompt_text: Optional[str] = Form(default=None),
    user_consent: bool = Form(..., description="Bắt buộc xác nhận đồng ý gửi PDF lên Gemini AI"),
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: AIPdfService = Depends(get_ai_pdf_service),
) -> ApiResponse[PdfAnalyzeApiResult]:
    raw_bytes = await file.read()
    result = await run_in_threadpool(
        service.analyze_uploaded_pdf,
        filename=file.filename or "document.pdf",
        content_type=file.content_type,
        raw_bytes=raw_bytes,
        task_type=task_type,
        user_consent=user_consent,
        prompt_text=prompt_text,
        user=current_user,
        guest_session=guest_session,
    )
    return ApiResponse(
        success=True,
        message="Đã phân tích tài liệu PDF bằng Gemini AI thành công.",
        data=result,
    )


@router.post(
    "/triage-pdf",
    response_model=ApiResponse[PdfTriageResult],
    dependencies=[Depends(rate_limit_dependency("ai"))],
    summary="Phân loại thông minh PDF & gợi ý công cụ bằng Gemini Decisions API",
)
async def triage_pdf(
    file: UploadFile = File(..., description="Tệp PDF cần phân loại nhanh"),
    user_consent: bool = Form(..., description="Bắt buộc xác nhận đồng ý gửi PDF lên Gemini AI"),
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: AIPdfService = Depends(get_ai_pdf_service),
) -> ApiResponse[PdfTriageResult]:
    raw_bytes = await file.read()
    result = await run_in_threadpool(
        service.triage_uploaded_pdf,
        filename=file.filename or "document.pdf",
        content_type=file.content_type,
        raw_bytes=raw_bytes,
        user_consent=user_consent,
        user=current_user,
        guest_session=guest_session,
    )
    return ApiResponse(
        success=True,
        message="Đã phân loại tài liệu và đề xuất công cụ phù hợp.",
        data=result,
    )


@router.post(
    "/conversations/{conversation_id}/ask",
    response_model=ApiResponse[PdfAnalyzeApiResult],
    dependencies=[Depends(rate_limit_dependency("ai"))],
    summary="Hỏi đáp tiếp nối nhiều lượt trên tài liệu PDF đã tải lên",
)
async def ask_follow_up(
    conversation_id: uuid.UUID,
    payload: FollowUpQuestionRequest,
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: AIPdfService = Depends(get_ai_pdf_service),
) -> ApiResponse[PdfAnalyzeApiResult]:
    result = await run_in_threadpool(
        service.ask_follow_up,
        conversation_id=conversation_id,
        question=payload.question,
        user_consent=payload.user_consent,
        user=current_user,
        guest_session=guest_session,
    )
    return ApiResponse(success=True, data=result)


@router.get(
    "/conversations/{conversation_id}",
    response_model=ApiResponse[ConversationDetailResponse],
    summary="Xem lịch sử hội thoại AI PDF",
)
def get_conversation(
    conversation_id: uuid.UUID,
    current_user: Optional[User] = Depends(get_optional_current_user),
    guest_session: Optional[GuestSession] = Depends(get_optional_guest_session),
    service: AIPdfService = Depends(get_ai_pdf_service),
) -> ApiResponse[ConversationDetailResponse]:
    detail = service.get_conversation_detail(
        conversation_id=conversation_id,
        user=current_user,
        guest_session=guest_session,
    )
    return ApiResponse(success=True, data=detail)
