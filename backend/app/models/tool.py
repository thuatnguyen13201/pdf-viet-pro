from __future__ import annotations

import uuid

from sqlalchemy import Boolean, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UUIDTimestampMixin


class ToolCategory(Base, UUIDTimestampMixin):
    __tablename__ = "tool_categories"

    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    tools: Mapped[list["Tool"]] = relationship(back_populates="category")


class Tool(Base, UUIDTimestampMixin):
    __tablename__ = "tools"

    category_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("tool_categories.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    tool_number: Mapped[int] = mapped_column(Integer, unique=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default="planned", nullable=False, index=True
    )  # active | planned | maintenance
    is_guest_allowed: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    max_file_size_mb: Mapped[int] = mapped_column(Integer, default=50, nullable=False)
    is_popular: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    category: Mapped["ToolCategory"] = relationship(back_populates="tools")
