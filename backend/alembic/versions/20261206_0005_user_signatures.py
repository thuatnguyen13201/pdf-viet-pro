"""Add user_signatures table for Image Studio signature vault.

Revision ID: 20261206_0005
Revises: 20261205_0004
Create Date: 2026-12-06 08:30:00+00:00
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20261206_0005"
down_revision: Union[str, None] = "20261205_0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if "user_signatures" not in tables:
        op.create_table(
            "user_signatures",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("stored_file_id", sa.Uuid(), sa.ForeignKey("files.id", ondelete="CASCADE"), nullable=False),
            sa.Column("name", sa.String(150), nullable=False),
            sa.Column("width", sa.Integer(), nullable=False, server_default="300"),
            sa.Column("height", sa.Integer(), nullable=False, server_default="120"),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_user_signatures_user_id", "user_signatures", ["user_id"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "user_signatures" in set(inspector.get_table_names()):
        op.drop_index("ix_user_signatures_user_id", table_name="user_signatures")
        op.drop_table("user_signatures")
