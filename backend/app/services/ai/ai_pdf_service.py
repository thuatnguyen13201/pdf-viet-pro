from __future__ import annotations

import hashlib
import io
import uuid
from datetime import timedelta
from typing import Literal, Optional

from fastapi import status
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.core.security import utc_now
from app.models.file import StoredFile
from app.models.user import GuestSession, User
from app.repositories.ai_repo import AIRepository
from app.repositories.user_repo import UserRepository
from app.schemas.ai import (
    CitationItem,
    ConversationDetailResponse,
    ConversationMessageItem,
    PdfAnalyzeApiResult,
    PdfTriageResult,
)
from app.services.ai.gemini_provider import GeminiProvider
from app.services.antivirus_service import AntivirusService
from app.services.runtime_settings_helper import get_effective_max_upload_mb

TaskType = Literal["summary", "qa", "translate_en_vi", "translate_vi_en"]


class AIPdfService:
    """Dịch vụ xử lý AI PDF kết hợp kiểm tra file, quyền đồng ý, lưu hội thoại và gọi Gemini."""

    def __init__(
        self,
        ai_repo: AIRepository,
        user_repo: UserRepository,
        provider: Optional[GeminiProvider] = None,
        antivirus: Optional[AntivirusService] = None,
    ) -> None:
        self.ai_repo = ai_repo
        self.user_repo = user_repo
        self.provider = provider or GeminiProvider()
        self.antivirus = antivirus or AntivirusService()
        self.settings = get_settings()

    def _validate_pdf_bytes(self, filename: str, content_type: Optional[str], raw_bytes: bytes) -> int:
        if not raw_bytes:
            raise AppException(
                message="Tệp tải lên bị rỗng. Vui lòng chọn tệp PDF hợp lệ.",
                code="EMPTY_FILE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        effective_max_mb = get_effective_max_upload_mb(self.ai_repo.db)
        if len(raw_bytes) > effective_max_mb * 1024 * 1024:
            raise AppException(
                message=f"Dung lượng tệp vượt quá giới hạn {effective_max_mb} MB.",
                code="FILE_TOO_LARGE",
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )
        self.antivirus.scan_bytes(raw_bytes, filename)

        # Kiểm tra chữ ký file (magic bytes) và phần mở rộng
        if not raw_bytes.lstrip().startswith(b"%PDF-"):
            raise AppException(
                message="Định dạng tệp không hợp lệ. Chỉ chấp nhận tệp PDF thực sự (%PDF-).",
                code="INVALID_PDF_SIGNATURE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        allowed_mimes = {"application/pdf", "application/x-pdf", "application/octet-stream", None, ""}
        if content_type not in allowed_mimes:
            raise AppException(
                message="Loại MIME của tệp không phải PDF hợp lệ.",
                code="INVALID_MIME_TYPE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        try:
            reader = PdfReader(io.BytesIO(raw_bytes))
            if reader.is_encrypted:
                raise AppException(
                    message="Tệp PDF đang được bảo vệ bằng mật khẩu. Vui lòng mở khóa trước khi dùng AI.",
                    code="PDF_ENCRYPTED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            page_count = len(reader.pages)
            if page_count <= 0:
                raise AppException(
                    message="Tệp PDF không có trang nào để xử lý.",
                    code="PDF_NO_PAGES",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            return page_count
        except AppException:
            raise
        except PdfReadError:
            raise AppException(
                message=f"Tệp '{filename}' bị hỏng hoặc cấu trúc PDF không hợp lệ.",
                code="CORRUPTED_PDF",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

    @staticmethod
    def _ensure_consent(user_consent: bool) -> None:
        if not user_consent:
            raise AppException(
                message=(
                    "Bạn cần xác nhận đồng ý gửi nội dung tài liệu PDF tới Gemini AI "
                    "trước khi xử lý."
                ),
                code="AI_CONSENT_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

    def _check_guest_quota(self, guest_session: Optional[GuestSession]) -> None:
        if guest_session is None:
            return
        if guest_session.daily_usage_count >= guest_session.daily_limit:
            raise AppException(
                message=(
                    "Phiên khách đã dùng hết hạn mức miễn phí trong ngày. "
                    "Vui lòng đăng nhập hoặc đăng ký tài khoản để tiếp tục."
                ),
                code="GUEST_QUOTA_EXCEEDED",
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            )

    @staticmethod
    def _build_instruction(task_type: TaskType, prompt_text: Optional[str]) -> str:
        clean_prompt = (prompt_text or "").strip()
        if task_type == "summary":
            base = (
                "Hãy tóm tắt toàn diện tài liệu PDF này bằng tiếng Việt rõ ràng theo các ý chính, "
                "kết luận quan trọng và dẫn nguồn số trang cụ thể."
            )
            return f"{base}\nYêu cầu bổ sung của người dùng: {clean_prompt}" if clean_prompt else base
        if task_type == "translate_en_vi":
            base = (
                "Hãy dịch toàn bộ nội dung chính xác từ tiếng Anh sang tiếng Việt tự nhiên, "
                "giữ đúng thuật ngữ chuyên ngành và dẫn nguồn trang tương ứng."
            )
            return f"{base}\nGhi chú thêm: {clean_prompt}" if clean_prompt else base
        if task_type == "translate_vi_en":
            base = (
                "Hãy dịch nội dung tài liệu từ tiếng Việt sang tiếng Anh chuyên nghiệp, "
                "giữ nguyên cấu trúc ý và ghi chú số trang tham chiếu."
            )
            return f"{base}\nNotes: {clean_prompt}" if clean_prompt else base

        if not clean_prompt:
            raise AppException(
                message="Vui lòng nhập câu hỏi của bạn về tài liệu PDF.",
                code="QUESTION_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return (
            f"Hãy trả lời câu hỏi sau bằng tiếng Việt dựa trên tài liệu PDF, "
            f"kèm trích dẫn số trang cụ thể:\n{clean_prompt}"
        )

    def _register_file_metadata(
        self,
        filename: str,
        raw_bytes: bytes,
        page_count: int,
        user: Optional[User],
        guest_session: Optional[GuestSession],
    ) -> StoredFile:
        safe_name = filename.replace("\\", "/").split("/")[-1][:250] or "document.pdf"
        file_uuid = uuid.uuid4()
        sha256_hex = hashlib.sha256(raw_bytes).hexdigest()
        stored = StoredFile(
            id=file_uuid,
            owner_user_id=user.id if user else None,
            guest_session_id=guest_session.id if guest_session else None,
            bucket=self.settings.s3_bucket_name,
            storage_key=f"ai-uploads/{file_uuid}/{safe_name}",
            original_filename=safe_name,
            mime_type="application/pdf",
            extension="pdf",
            size_bytes=len(raw_bytes),
            sha256_hash=sha256_hex,
            page_count=page_count,
            is_encrypted=False,
            is_ai_consented=True,
            expires_at=utc_now() + timedelta(hours=24),
        )
        self.ai_repo.db.add(stored)
        self.ai_repo.db.commit()
        self.ai_repo.db.refresh(stored)
        return stored

    @staticmethod
    def _sanitize_citations(
        analysis,
        max_pages: int,
    ) -> None:
        if not analysis.has_sufficient_info:
            analysis.citations = []
            return
        valid = [
            c for c in analysis.citations if 1 <= c.page_number <= max(1, max_pages)
        ]
        analysis.citations = valid

    def analyze_uploaded_pdf(
        self,
        filename: str,
        content_type: Optional[str],
        raw_bytes: bytes,
        task_type: TaskType,
        user_consent: bool,
        prompt_text: Optional[str] = None,
        user: Optional[User] = None,
        guest_session: Optional[GuestSession] = None,
    ) -> PdfAnalyzeApiResult:
        self._ensure_consent(user_consent)
        self._check_guest_quota(guest_session)
        page_count = self._validate_pdf_bytes(filename, content_type, raw_bytes)
        instruction = (
            f"{self._build_instruction(task_type, prompt_text)}\n"
            f"(Lưu ý: Tài liệu PDF này có tổng cộng {page_count} trang, đánh số từ trang 1 đến trang {page_count}.)"
        )

        stored_file = self._register_file_metadata(
            filename=filename,
            raw_bytes=raw_bytes,
            page_count=page_count,
            user=user,
            guest_session=guest_session,
        )

        convo = self.ai_repo.create_conversation(
            title=f"{stored_file.original_filename} ({task_type})",
            model_name=self.settings.gemini_model_chat,
            user_consent_granted=True,
            user_id=user.id if user else None,
            guest_session_id=guest_session.id if guest_session else None,
            file_id=stored_file.id,
        )

        self.ai_repo.add_message(
            conversation_id=convo.id,
            role="user",
            task_type=task_type,
            content=prompt_text or f"Yêu cầu {task_type} trên {stored_file.original_filename}",
        )

        output = self.provider.analyze_pdf(
            pdf_bytes=raw_bytes,
            instruction_prompt=instruction,
        )
        self._sanitize_citations(output.analysis, page_count)

        self.ai_repo.update_last_interaction(convo, output.interaction_id)
        citations_dicts = [c.model_dump() for c in output.analysis.citations]
        assistant_msg = self.ai_repo.add_message(
            conversation_id=convo.id,
            role="assistant",
            task_type=task_type,
            content=output.analysis.answer_markdown,
            has_sufficient_info=output.analysis.has_sufficient_info,
            citations=citations_dicts,
            interaction_id=output.interaction_id,
        )

        self.ai_repo.record_api_usage(
            model_name=output.model_used,
            endpoint="analyze_pdf",
            input_tokens=output.input_tokens,
            output_tokens=output.output_tokens,
            total_tokens=output.total_tokens,
            user_id=user.id if user else None,
            guest_session_id=guest_session.id if guest_session else None,
        )
        if guest_session is not None and user is None:
            self.user_repo.increment_guest_usage(guest_session)

        return PdfAnalyzeApiResult(
            conversation_id=convo.id,
            message_id=assistant_msg.id,
            filename=stored_file.original_filename,
            page_count=page_count,
            task_type=task_type,
            model_used=output.model_used,
            interaction_id=output.interaction_id,
            analysis=output.analysis,
            total_tokens=output.total_tokens,
            created_at=assistant_msg.created_at,
        )

    def ask_follow_up(
        self,
        conversation_id: uuid.UUID,
        question: str,
        user_consent: bool,
        user: Optional[User] = None,
        guest_session: Optional[GuestSession] = None,
    ) -> PdfAnalyzeApiResult:
        self._ensure_consent(user_consent)
        self._check_guest_quota(guest_session)

        convo = self.ai_repo.get_conversation(conversation_id)
        if convo is None:
            raise AppException(
                message="Không tìm thấy hội thoại AI PDF.",
                code="CONVERSATION_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        # Kiểm tra quyền sở hữu (không truy cập chéo dữ liệu)
        if user is not None and convo.user_id != user.id:
            raise AppException(
                message="Bạn không có quyền truy cập hội thoại này.",
                code="FORBIDDEN_CONVERSATION",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if user is None and (
            guest_session is None or convo.guest_session_id != guest_session.id
        ):
            raise AppException(
                message="Bạn không có quyền truy cập hội thoại phiên khách này.",
                code="FORBIDDEN_CONVERSATION",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if not convo.last_interaction_id:
            raise AppException(
                message="Hội thoại chưa có ngữ cảnh Gemini để hỏi tiếp. Vui lòng tải lại PDF.",
                code="MISSING_INTERACTION_CONTEXT",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        self.ai_repo.add_message(
            conversation_id=convo.id,
            role="user",
            task_type="qa",
            content=question,
        )

        stored_file = (
            self.ai_repo.db.get(StoredFile, convo.file_id) if convo.file_id else None
        )
        actual_page_count = (
            stored_file.page_count if stored_file and stored_file.page_count else 1
        )

        output = self.provider.analyze_pdf(
            pdf_bytes=b"",
            instruction_prompt=(
                f"Câu hỏi tiếp theo về tài liệu PDF trước đó "
                f"(tài liệu có {actual_page_count} trang, đánh số 1–{actual_page_count}; "
                f"trả lời tiếng Việt kèm dẫn trang, nếu không có thông tin phải đặt has_sufficient_info=false):\n{question}"
            ),
            previous_interaction_id=convo.last_interaction_id,
        )
        self._sanitize_citations(output.analysis, actual_page_count)

        self.ai_repo.update_last_interaction(convo, output.interaction_id)
        citations_dicts = [c.model_dump() for c in output.analysis.citations]
        assistant_msg = self.ai_repo.add_message(
            conversation_id=convo.id,
            role="assistant",
            task_type="qa",
            content=output.analysis.answer_markdown,
            has_sufficient_info=output.analysis.has_sufficient_info,
            citations=citations_dicts,
            interaction_id=output.interaction_id,
        )

        self.ai_repo.record_api_usage(
            model_name=output.model_used,
            endpoint="ask_follow_up",
            input_tokens=output.input_tokens,
            output_tokens=output.output_tokens,
            total_tokens=output.total_tokens,
            user_id=user.id if user else None,
            guest_session_id=guest_session.id if guest_session else None,
        )
        if guest_session is not None and user is None:
            self.user_repo.increment_guest_usage(guest_session)

        return PdfAnalyzeApiResult(
            conversation_id=convo.id,
            message_id=assistant_msg.id,
            filename=convo.title,
            page_count=actual_page_count,
            task_type="qa",
            model_used=output.model_used,
            interaction_id=output.interaction_id,
            analysis=output.analysis,
            total_tokens=output.total_tokens,
            created_at=assistant_msg.created_at,
        )

    def triage_uploaded_pdf(
        self,
        filename: str,
        content_type: Optional[str],
        raw_bytes: bytes,
        user_consent: bool,
        user: Optional[User] = None,
        guest_session: Optional[GuestSession] = None,
    ) -> PdfTriageResult:
        self._ensure_consent(user_consent)
        self._check_guest_quota(guest_session)
        page_count = self._validate_pdf_bytes(filename, content_type, raw_bytes)

        triage = self.provider.triage_pdf(raw_bytes)
        recommended: list[str] = ["ai-summarize-pdf"]
        if triage.is_scanned_pdf:
            recommended.insert(0, "ocr-scanned-pdf")
        if triage.has_dense_tables:
            recommended.append("pdf-to-excel")
        if triage.contains_sensitive_info:
            recommended.append("redact-pdf")

        self.ai_repo.record_api_usage(
            model_name=triage.model_used,
            endpoint="triage_pdf",
            input_tokens=0,
            output_tokens=0,
            total_tokens=0,
            user_id=user.id if user else None,
            guest_session_id=guest_session.id if guest_session else None,
        )

        return PdfTriageResult(
            filename=filename,
            page_count=page_count,
            is_scanned_pdf=triage.is_scanned_pdf,
            is_scanned_confidence=triage.is_scanned_confidence,
            has_dense_tables=triage.has_dense_tables,
            has_dense_tables_confidence=triage.has_dense_tables_confidence,
            contains_sensitive_info=triage.contains_sensitive_info,
            contains_sensitive_info_confidence=triage.contains_sensitive_info_confidence,
            recommended_tools=recommended,
            model_used=triage.model_used,
        )

    def get_conversation_detail(
        self,
        conversation_id: uuid.UUID,
        user: Optional[User] = None,
        guest_session: Optional[GuestSession] = None,
    ) -> ConversationDetailResponse:
        convo = self.ai_repo.get_conversation(conversation_id)
        if convo is None:
            raise AppException(
                message="Không tìm thấy hội thoại.",
                code="CONVERSATION_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if user is not None and convo.user_id != user.id:
            raise AppException(
                message="Bạn không có quyền xem hội thoại này.",
                code="FORBIDDEN_CONVERSATION",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if user is None and (
            guest_session is None or convo.guest_session_id != guest_session.id
        ):
            raise AppException(
                message="Bạn không có quyền xem hội thoại này.",
                code="FORBIDDEN_CONVERSATION",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        items = [
            ConversationMessageItem(
                id=msg.id,
                role=msg.role,
                task_type=msg.task_type,
                content=msg.content,
                has_sufficient_info=msg.has_sufficient_info,
                citations=[CitationItem(**c) for c in (msg.citations_json or [])],
                created_at=msg.created_at,
            )
            for msg in sorted(convo.messages, key=lambda m: m.created_at)
        ]
        return ConversationDetailResponse(
            id=convo.id,
            title=convo.title,
            model_name=convo.model_name,
            created_at=convo.created_at,
            messages=items,
        )
