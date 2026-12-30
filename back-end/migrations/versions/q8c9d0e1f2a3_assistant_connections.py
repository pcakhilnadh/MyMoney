"""connected AI assistants, for the user to see and disconnect

Revision ID: q8c9d0e1f2a3
Revises: p7b8c9d0e1f2
Create Date: 2026-12-30

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "q8c9d0e1f2a3"
down_revision: Union[str, Sequence[str], None] = "p7b8c9d0e1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "assistant_connections",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("profiles.id"), nullable=False),
        sa.Column("grant_id", sa.String(512), nullable=False, unique=True),
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("connected_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("disconnected_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_assistant_connections_user_id", "assistant_connections", ["user_id"])


def downgrade() -> None:
    op.drop_table("assistant_connections")
