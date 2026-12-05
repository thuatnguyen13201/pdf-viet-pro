from __future__ import annotations

import uuid
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.ai import AIConversation, AIMessage, DocumentChunk
from app.models.billing_admin import APIUsage


class AIRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def create_conversation(
        self,
        title: str,
        model_name: str,
        user_consent_granted: bool,
        user_id: Optional[uuid.UUID] = None,
        guest_session_id: Optional[uuid.UUID] = None,
        file_id: Optional[uuid.UUID] = None,
    ) -> AIConversation:
        convo = AIConversation(
            user_id=user_id,
            guest_session_id=guest_session_id,
            file_id=file_id,
            title=title[:255],
            provider="gemini",
            model_name=model_name,
            user_consent_granted=user_consent_granted,
        )
        self.db.add(convo)
        self.db.commit()
        self.db.refresh(convo)
        return convo

    def get_conversation(self, conversation_id: uuid.UUID) -> Optional[AIConversation]:
        stmt = (
            select(AIConversation)
            .options(selectinload(AIConversation.messages))
            .where(AIConversation.id == conversation_id, AIConversation.deleted_at.is_(None))
        )
        return self.db.scalar(stmt)

    def update_last_interaction(
        self, convo: AIConversation, interaction_id: Optional[str]
    ) -> None:
        if interaction_id:
            convo.last_interaction_id = interaction_id
            self.db.add(convo)
            self.db.commit()

    def add_message(
        self,
        conversation_id: uuid.UUID,
        role: str,
        task_type: str,
        content: str,
        has_sufficient_info: bool = True,
        citations: Optional[list[dict]] = None,
        interaction_id: Optional[str] = None,
    ) -> AIMessage:
        msg = AIMessage(
            conversation_id=conversation_id,
            role=role,
            task_type=task_type,
            content=content,
            has_sufficient_info=has_sufficient_info,
            citations_json=citations or [],
            interaction_id=interaction_id,
        )
        self.db.add(msg)
        self.db.commit()
        self.db.refresh(msg)
        return msg

    def save_chunks(
        self,
        file_id: uuid.UUID,
        chunks: list[tuple[int, int, str, Optional[list[float]]]],
    ) -> None:
        for page_num, idx, text_chunk, embedding in chunks:
            self.db.add(
                DocumentChunk(
                    file_id=file_id,
                    page_number=page_num,
                    chunk_index=idx,
                    content=text_chunk,
                    embedding=embedding,
                )
            )
        self.db.commit()

    def record_api_usage(
        self,
        model_name: str,
        endpoint: str,
        input_tokens: int,
        output_tokens: int,
        total_tokens: int,
        user_id: Optional[uuid.UUID] = None,
        guest_session_id: Optional[uuid.UUID] = None,
    ) -> APIUsage:
        usage = APIUsage(
            user_id=user_id,
            guest_session_id=guest_session_id,
            provider="gemini",
            model_name=model_name,
            endpoint=endpoint,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            total_tokens=total_tokens,
        )
        self.db.add(usage)
        self.db.commit()
        self.db.refresh(usage)
        return usage
