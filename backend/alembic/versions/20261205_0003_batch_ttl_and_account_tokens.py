"""Add Batch, UserToken tables and TTL deletion tracking columns.

Revision ID: 20261205_0003
Revises: 20261205_0002
Create Date: 2026-12-05 00:15:00+00:00
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20261205_0003"
down_revision: Union[str, None] = "20261205_0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    # 1. StoredFile TTL deletion tracking columns
    file_cols = {c["name"] for c in inspector.get_columns("files")}
    if "deletion_status" not in file_cols:
        op.add_column(
            "files",
            sa.Column("deletion_status", sa.String(32), nullable=False, server_default="active"),
        )
        op.create_index("ix_files_deletion_status", "files", ["deletion_status"], unique=False)
    if "deletion_attempts" not in file_cols:
        op.add_column(
            "files",
            sa.Column("deletion_attempts", sa.Integer(), nullable=False, server_default="0"),
        )
    if "last_delete_error" not in file_cols:
        op.add_column(
            "files",
            sa.Column("last_delete_error", sa.String(512), nullable=True),
        )

    # 2. User verified_at
    user_cols = {c["name"] for c in inspector.get_columns("users")}
    if "verified_at" not in user_cols:
        op.add_column("users", sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True))

    # 3. batches table
    if "batches" not in tables:
        op.create_table(
            "batches",
            sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
            sa.Column("owner_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("guest_session_id", sa.Uuid(), sa.ForeignKey("guest_sessions.id", ondelete="SET NULL"), nullable=True),
            sa.Column("tool_slug", sa.String(100), nullable=False),
            sa.Column("status", sa.String(32), nullable=False, server_default="pending"),
            sa.Column("options_json", sa.JSON(), nullable=True),
            sa.Column("actor_idempotency_key", sa.String(128), nullable=True),
            sa.Column("total_files", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("completed_files", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("failed_files", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("cancelled_files", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("zip_file_id", sa.Uuid(), sa.ForeignKey("files.id", ondelete="SET NULL"), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_batches_owner_user_id", "batches", ["owner_user_id"], unique=False)
        op.create_index("ix_batches_guest_session_id", "batches", ["guest_session_id"], unique=False)
        op.create_index("ix_batches_tool_slug", "batches", ["tool_slug"], unique=False)
        op.create_index("ix_batches_status", "batches", ["status"], unique=False)
        op.create_index("ix_batches_expires_at", "batches", ["expires_at"], unique=False)
        op.create_index("ix_batches_actor_idempotency_key", "batches", ["actor_idempotency_key"], unique=True)

    # 4. processing_jobs celery_task_id
    job_cols = {c["name"] for c in inspector.get_columns("processing_jobs")}
    if "celery_task_id" not in job_cols:
        op.add_column("processing_jobs", sa.Column("celery_task_id", sa.String(128), nullable=True))
        op.create_index("ix_processing_jobs_celery_task_id", "processing_jobs", ["celery_task_id"], unique=False)

    # 5. user_tokens table
    if "user_tokens" not in tables:
        op.create_table(
            "user_tokens",
            sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
            sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("purpose", sa.String(32), nullable=False),
            sa.Column("token_hash", sa.String(128), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_user_tokens_user_id", "user_tokens", ["user_id"], unique=False)
        op.create_index("ix_user_tokens_purpose", "user_tokens", ["purpose"], unique=False)
        op.create_index("ix_user_tokens_token_hash", "user_tokens", ["token_hash"], unique=True)
        op.create_index("ix_user_tokens_expires_at", "user_tokens", ["expires_at"], unique=False)

    # 6. Kích hoạt 10 công cụ Giai đoạn 4 nếu bảng tools đã có bản ghi 'planned'
    if "tools" in tables:
        op.execute(
            sa.text(
                """
                UPDATE tools
                SET status = 'active'
                WHERE status = 'planned'
                  AND slug IN (
                    'word-to-pdf', 'excel-to-pdf', 'powerpoint-to-pdf',
                    'pdf-to-word', 'pdf-to-excel', 'pdf-to-powerpoint',
                    'html-to-pdf', 'pdf-to-pdfa', 'pdf-to-epub', 'epub-to-pdf'
                  )
                """
            )
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if "user_tokens" in tables:
        op.drop_table("user_tokens")
    job_cols = {c["name"] for c in inspector.get_columns("processing_jobs")}
    if "celery_task_id" in job_cols:
        op.drop_column("processing_jobs", "celery_task_id")
    if "batches" in tables:
        op.drop_table("batches")
    user_cols = {c["name"] for c in inspector.get_columns("users")}
    if "verified_at" in user_cols:
        op.drop_column("users", "verified_at")
    file_cols = {c["name"] for c in inspector.get_columns("files")}
    for col in ("last_delete_error", "deletion_attempts", "deletion_status"):
        if col in file_cols:
            op.drop_column("files", col)
