"""Add Google OAuth fields on users and oauth_accounts / oauth_states tables.

Revision ID: 20261205_0004
Revises: 20261205_0003
Create Date: 2026-12-05 17:20:00+00:00
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20261205_0004"
down_revision: Union[str, None] = "20261205_0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    user_cols = {c["name"] for c in inspector.get_columns("users")}
    if "avatar_url" not in user_cols:
        op.add_column("users", sa.Column("avatar_url", sa.String(512), nullable=True))
    if "auth_provider" not in user_cols:
        op.add_column(
            "users",
            sa.Column("auth_provider", sa.String(32), nullable=False, server_default="local"),
        )

    if "oauth_accounts" not in tables:
        op.create_table(
            "oauth_accounts",
            sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
            sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("provider", sa.String(32), nullable=False),
            sa.Column("provider_user_id", sa.String(255), nullable=False),
            sa.Column("provider_email", sa.String(255), nullable=False),
            sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("avatar_url", sa.String(512), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("provider", "provider_user_id", name="uq_oauth_accounts_provider_sub"),
        )
        op.create_index("ix_oauth_accounts_user_id", "oauth_accounts", ["user_id"], unique=False)
        op.create_index("ix_oauth_accounts_provider", "oauth_accounts", ["provider"], unique=False)
        op.create_index(
            "ix_oauth_accounts_provider_user_id", "oauth_accounts", ["provider_user_id"], unique=False
        )

    if "oauth_states" not in tables:
        op.create_table(
            "oauth_states",
            sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
            sa.Column("provider", sa.String(32), nullable=False),
            sa.Column("state_hash", sa.String(128), nullable=False),
            sa.Column("nonce", sa.String(128), nullable=False),
            sa.Column("code_verifier", sa.String(255), nullable=False),
            sa.Column("redirect_uri", sa.String(512), nullable=False),
            sa.Column("next_path", sa.String(255), nullable=False, server_default="/ai-pdf"),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_oauth_states_provider", "oauth_states", ["provider"], unique=False)
        op.create_index("ix_oauth_states_state_hash", "oauth_states", ["state_hash"], unique=True)
        op.create_index("ix_oauth_states_expires_at", "oauth_states", ["expires_at"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if "oauth_states" in tables:
        op.drop_table("oauth_states")
    if "oauth_accounts" in tables:
        op.drop_table("oauth_accounts")
    user_cols = {c["name"] for c in inspector.get_columns("users")}
    for col in ("auth_provider", "avatar_url"):
        if col in user_cols:
            op.drop_column("users", col)
