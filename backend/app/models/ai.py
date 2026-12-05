from __future__ import annotations

import uuid

from sqlalchemy import Boolean, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, EmbeddingVectorType, JSONType, SoftDeleteMixin, UUIDTimestampMixin


class AIConversation(Base, UUIDTimestampMixin, SoftDeleteMixin):
    __tablename__ = "ai_conversations"

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    guest_session_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("guest_sessions.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    file_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("files.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    provider: Mapped[str] = mapped_column(String(50), default="gemini", nullable=False)
    model_name: Mapped[str] = mapped_column(String(100), default="gemini-4-hydrogen", nullable=False)
    last_interaction_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    user_consent_granted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    messages: Mapped[list["AIMessage"]] = relationship(
        back_populates="conversation",
        cascade="all, delete-orphan",
    )


class AIMessage(Base, UUIDTimestampMixin):
    __tablename__ = "ai_messages"

    conversation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("ai_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # user | assistant
    task_type: Mapped[str] = mapped_column(
        String(32), default="qa", nullable=False
    )  # summary | qa | translate
    content: Mapped[str] = mapped_column(Text, nullable=False)
    has_sufficient_info: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    citations_json: Mapped[list | None] = mapped_column(JSONType, nullable=True)
    interaction_id: Mapped[str | None] = mapped_column(String(255), nullable=True)

    conversation: Mapped["AIConversation"] = relationship(back_populates="messages")


class DocumentChunk(Base, UUIDTimestampMixin):
    """Lưu các đoạn văn bản trích xuất kèm số trang và vector embedding (pgvector)."""

    __tablename__ = "document_chunks"

    file_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("files.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    page_number: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float] | None] = mapped_column(EmbeddingVectorType, nullable=True)
