from __future__ import annotations

import hashlib
import uuid
from datetime import timedelta
from typing import Any, Optional
from urllib.parse import quote

from fastapi import status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.core.security import utc_now
from app.engines.pdf_engine import PdfEngine
from app.models.file import StoredFile
from app.models.processing import ProcessingJob, ProcessingResult, UserHistory
from app.models.tool import Tool, ToolCategory
from app.models.user import GuestSession, User
from app.repositories.user_repo import UserRepository
from app.schemas.pdf import HistoryItemResponse, PdfProcessResultResponse
from app.services.antivirus_service import AntivirusService
from app.services.storage_service import (
    ObjectStorageBackend,
    create_download_token,
    get_storage_backend,
    verify_download_token,
)
from app.services.tool_catalog_service import ToolCatalogService


class PdfToolService:
    """Điều phối xử lý PDF thực tế, lưu Object Storage, ghi Job/Result/History và cấp URL tải."""

    def __init__(
        self,
        db: Session,
        user_repo: UserRepository,
        storage: Optional[ObjectStorageBackend] = None,
        engine: Optional[PdfEngine] = None,
        antivirus: Optional[AntivirusService] = None,
    ) -> None:
        self.db = db
        self.user_repo = user_repo
        self.storage = storage or get_storage_backend()
        self.engine = engine or PdfEngine()
        self.antivirus = antivirus or AntivirusService()
        self.settings = get_settings()

    def _ensure_tool_record(self, tool_slug: str) -> Tool:
        tool = self.db.scalar(select(Tool).where(Tool.slug == tool_slug))
        if tool is not None:
            return tool

        catalog = ToolCatalogService().get_catalog()
        for cat_schema in catalog.categories:
            for item in cat_schema.tools:
                if item.slug == tool_slug:
                    cat = self.db.scalar(
                        select(ToolCategory).where(ToolCategory.slug == cat_schema.slug)
                    )
                    if cat is None:
                        cat = ToolCategory(
                            slug=cat_schema.slug,
                            name=cat_schema.name,
                            description=cat_schema.description,
                        )
                        self.db.add(cat)
                        self.db.flush()
                    tool = Tool(
                        category_id=cat.id,
                        tool_number=item.tool_number,
                        slug=item.slug,
                        name=item.name,
                        description=item.description,
                        status=item.status,
                        is_guest_allowed=item.is_guest_allowed,
                        is_popular=item.is_popular,
                    )
                    self.db.add(tool)
                    self.db.flush()
                    return tool

        raise AppException(
            message=f"Không tìm thấy công cụ '{tool_slug}'.",
            code="TOOL_NOT_FOUND",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    def _check_guest_quota(self, guest_session: Optional[GuestSession], user: Optional[User]) -> None:
        if user is not None or guest_session is None:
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
    def _sanitize_filename(raw_name: str) -> str:
        clean = raw_name.replace("\\", "/").split("/")[-1].strip()
        return clean[:250] or "tai-lieu.pdf"

    def _save_stored_file(
        self,
        filename: str,
        raw_bytes: bytes,
        mime_type: str,
        extension: str,
        storage_prefix: str,
        page_count: Optional[int],
        user: Optional[User],
        guest_session: Optional[GuestSession],
    ) -> StoredFile:
        file_id = uuid.uuid4()
        safe_name = self._sanitize_filename(filename)
        storage_key = f"{storage_prefix}/{file_id}/{safe_name}"
        self.storage.put_object(
            bucket=self.settings.s3_bucket_name,
            key=storage_key,
            data=raw_bytes,
            content_type=mime_type,
        )
        stored = StoredFile(
            id=file_id,
            owner_user_id=user.id if user else None,
            guest_session_id=guest_session.id if guest_session else None,
            bucket=self.settings.s3_bucket_name,
            storage_key=storage_key,
            original_filename=safe_name,
            mime_type=mime_type,
            extension=extension,
            size_bytes=len(raw_bytes),
            sha256_hash=hashlib.sha256(raw_bytes).hexdigest(),
            page_count=page_count,
            is_encrypted=False,
            is_ai_consented=False,
            expires_at=utc_now() + timedelta(hours=24),
        )
        self.db.add(stored)
        self.db.flush()
        return stored

    def process_tool(
        self,
        tool_slug: str,
        uploaded_files: list[tuple[str, str | None, bytes]],
        options: dict[str, Any],
        user: Optional[User] = None,
        guest_session: Optional[GuestSession] = None,
    ) -> PdfProcessResultResponse:
        self._check_guest_quota(guest_session, user)

        if not uploaded_files:
            raise AppException(
                message="Vui lòng chọn ít nhất 1 tệp để xử lý.",
                code="NO_FILES_PROVIDED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        total_input_bytes = 0
        normalized_inputs: list[tuple[str, bytes]] = []
        for fname, _, raw_bytes in uploaded_files:
            if not raw_bytes:
                raise AppException(
                    message=f"Tệp '{fname}' bị rỗng (0 byte).",
                    code="EMPTY_FILE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            if len(raw_bytes) > self.settings.max_upload_bytes:
                raise AppException(
                    message=f"Tệp '{fname}' vượt quá giới hạn {self.settings.max_upload_size_mb} MB.",
                    code="FILE_TOO_LARGE",
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                )
            safe_name = self._sanitize_filename(fname)
            self.antivirus.scan_bytes(raw_bytes, safe_name)
            total_input_bytes += len(raw_bytes)
            normalized_inputs.append((safe_name, raw_bytes))

        tool = self._ensure_tool_record(tool_slug)
        if tool.status != "active":
            raise AppException(
                message=f"Công cụ '{tool.name}' hiện đang tạm bảo trì hoặc chưa kích hoạt.",
                code="TOOL_NOT_ACTIVE",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE
                if tool.status == "maintenance"
                else status.HTTP_501_NOT_IMPLEMENTED,
            )
        if user is None and not tool.is_guest_allowed:
            raise AppException(
                message=f"Công cụ '{tool.name}' yêu cầu đăng nhập tài khoản thành viên.",
                code="TOOL_REQUIRES_MEMBER",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        tool_max_bytes = min(self.settings.max_upload_bytes, int(tool.max_file_size_mb or 50) * 1024 * 1024)
        for fname, raw_bytes in normalized_inputs:
            if len(raw_bytes) > tool_max_bytes:
                raise AppException(
                    message=f"Tệp '{fname}' vượt quá giới hạn {tool.max_file_size_mb} MB cho công cụ '{tool.name}'.",
                    code="FILE_TOO_LARGE",
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                )

        # Chạy engine xử lý thực tế trước khi ghi file đầu vào/đầu ra hoàn tất
        output = self.engine.process(tool_slug=tool_slug, files=normalized_inputs, options=options)

        first_name, first_bytes = normalized_inputs[0]
        first_ext = first_name.rsplit(".", 1)[-1].lower() if "." in first_name else "bin"
        first_mime = uploaded_files[0][1] or "application/octet-stream"

        # Lưu nguyên vẹn file gốc (không bao giờ ghi đè file gốc)
        source_file = self._save_stored_file(
            filename=first_name,
            raw_bytes=first_bytes,
            mime_type=first_mime,
            extension=first_ext,
            storage_prefix="uploads",
            page_count=output.input_page_count,
            user=user,
            guest_session=guest_session,
        )

        now = utc_now()
        job = ProcessingJob(
            owner_user_id=user.id if user else None,
            guest_session_id=guest_session.id if guest_session else None,
            tool_id=tool.id,
            source_file_id=source_file.id,
            status="Completed",
            progress_percent=100,
            options_json=options,
            started_at=now,
            completed_at=now,
        )
        self.db.add(job)
        self.db.flush()

        output_file = self._save_stored_file(
            filename=output.filename,
            raw_bytes=output.data,
            mime_type=output.mime_type,
            extension=output.extension,
            storage_prefix="outputs",
            page_count=output.output_page_count,
            user=user,
            guest_session=guest_session,
        )

        result_row = ProcessingResult(
            job_id=job.id,
            output_file_id=output_file.id,
            input_size_bytes=total_input_bytes,
            output_size_bytes=len(output.data),
            metadata_json=output.details,
        )
        self.db.add(result_row)

        history_row = UserHistory(
            user_id=user.id if user else None,
            guest_session_id=guest_session.id if guest_session else None,
            job_id=job.id,
            tool_slug=tool.slug,
            action_summary=f"{tool.name}: {first_name} → {output.filename}",
            status="Completed",
        )
        self.db.add(history_row)
        self.db.commit()

        if guest_session is not None and user is None:
            self.user_repo.increment_guest_usage(guest_session)

        out_size = len(output.data)
        reduction_pct = (
            round(((total_input_bytes - out_size) / total_input_bytes) * 100.0, 2)
            if total_input_bytes > 0
            else 0.0
        )
        size_reduced = out_size < total_input_bytes
        if tool_slug.startswith("compress") or tool_slug == "optimize-pdf":
            msg = (
                f"Đã {tool.name.lower()} thành công, giảm {reduction_pct}% dung lượng."
                if size_reduced
                else "Đã xử lý tệp xong. Dung lượng tệp gốc đã được tối ưu sẵn nên không giảm thêm."
            )
        else:
            msg = f"Đã thực hiện '{tool.name}' thành công."

        token = create_download_token(str(output_file.id))
        download_url = f"{self.settings.api_v1_prefix}/files/{output_file.id}/download?token={token}"

        return PdfProcessResultResponse(
            job_id=job.id,
            tool_slug=tool.slug,
            tool_name=tool.name,
            status="Completed",
            input_filename=first_name,
            output_file_id=output_file.id,
            output_filename=output_file.original_filename,
            output_mime_type=output_file.mime_type,
            input_size_bytes=total_input_bytes,
            output_size_bytes=out_size,
            size_reduction_percent=reduction_pct,
            size_reduced=size_reduced,
            input_page_count=output.input_page_count,
            output_page_count=output.output_page_count,
            download_url=download_url,
            message=msg,
            details=output.details,
            created_at=job.created_at,
        )

    def get_download_payload(
        self,
        file_id: uuid.UUID,
        token: Optional[str],
        user: Optional[User],
        guest_session: Optional[GuestSession],
    ) -> tuple[bytes, str, str]:
        stored = self.db.scalar(
            select(StoredFile).where(StoredFile.id == file_id, StoredFile.deleted_at.is_(None))
        )
        if stored is None:
            raise AppException(
                message="Không tìm thấy tệp hoặc tệp đã hết hạn.",
                code="FILE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        now = utc_now()
        expires_at = (
            stored.expires_at
            if stored.expires_at.tzinfo is not None
            else stored.expires_at.replace(tzinfo=now.tzinfo)
        )
        if expires_at <= now:
            raise AppException(
                message="Tệp đã hết hạn lưu trữ.",
                code="FILE_EXPIRED",
                status_code=status.HTTP_410_GONE,
            )

        has_valid_token = bool(token and verify_download_token(str(file_id), token))
        owns_as_user = bool(user is not None and stored.owner_user_id == user.id)
        owns_as_guest = bool(
            guest_session is not None and stored.guest_session_id == guest_session.id
        )

        if not (has_valid_token or owns_as_user or owns_as_guest):
            raise AppException(
                message="Bạn không có quyền tải xuống tệp này.",
                code="FORBIDDEN_FILE_ACCESS",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        data = self.storage.get_object(bucket=stored.bucket, key=stored.storage_key)
        encoded_name = quote(stored.original_filename)
        disposition = f"attachment; filename*=UTF-8''{encoded_name}"
        return data, stored.mime_type, disposition

    def list_history(
        self,
        user: Optional[User],
        guest_session: Optional[GuestSession],
        limit: int = 20,
    ) -> list[HistoryItemResponse]:
        if user is None and guest_session is None:
            return []

        stmt = select(UserHistory).order_by(desc(UserHistory.created_at)).limit(limit)
        if user is not None:
            stmt = stmt.where(UserHistory.user_id == user.id)
        else:
            stmt = stmt.where(UserHistory.guest_session_id == guest_session.id)  # type: ignore[union-attr]

        rows = list(self.db.scalars(stmt))
        items: list[HistoryItemResponse] = []
        for row in rows:
            output_file: Optional[StoredFile] = None
            if row.job_id is not None:
                res = self.db.scalar(
                    select(ProcessingResult).where(ProcessingResult.job_id == row.job_id)
                )
                if res is not None:
                    output_file = self.db.scalar(
                        select(StoredFile).where(StoredFile.id == res.output_file_id)
                    )
            download_url = None
            if output_file is not None:
                tok = create_download_token(str(output_file.id))
                download_url = f"{self.settings.api_v1_prefix}/files/{output_file.id}/download?token={tok}"

            items.append(
                HistoryItemResponse(
                    id=row.id,
                    job_id=row.job_id,
                    tool_slug=row.tool_slug,
                    action_summary=row.action_summary,
                    status=row.status,
                    output_file_id=output_file.id if output_file else None,
                    output_filename=output_file.original_filename if output_file else None,
                    download_url=download_url,
                    created_at=row.created_at,
                )
            )
        return items
