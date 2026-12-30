"""sign-ins of connected AI assistants, encrypted by the app

Revision ID: p7b8c9d0e1f2
Revises: o6a7b8c9d0e1
Create Date: 2026-12-30

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "p7b8c9d0e1f2"
down_revision: Union[str, Sequence[str], None] = "o6a7b8c9d0e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "assistant_sign_ins",
        sa.Column("collection", sa.String(80), primary_key=True),
        sa.Column("key", sa.String(512), primary_key=True),
        sa.Column("value", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_assistant_sign_ins_expires_at", "assistant_sign_ins", ["expires_at"])


def downgrade() -> None:
    op.drop_table("assistant_sign_ins")
