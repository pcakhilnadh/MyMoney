"""transactions suggested by an AI assistant, waiting for the user's review

Revision ID: o6a7b8c9d0e1
Revises: n5f6a7b8c9d0
Create Date: 2026-12-30

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "o6a7b8c9d0e1"
down_revision: Union[str, Sequence[str], None] = "n5f6a7b8c9d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "transaction_suggestions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("profiles.id"), nullable=False),
        sa.Column("source", sa.String(60), nullable=False),
        sa.Column("action", sa.String(10), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("transaction_id", sa.Uuid(), sa.ForeignKey("transactions.id"), nullable=True),
        sa.Column("base_version", sa.Integer(), nullable=True),
        sa.Column("proposed", sa.JSON(), nullable=True),
        sa.Column("external_ref", sa.String(200), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("action IN ('add', 'edit', 'delete')", name="ck_suggestion_action"),
        sa.CheckConstraint(
            "status IN ('pending', 'confirmed', 'dismissed')", name="ck_suggestion_status"
        ),
        sa.UniqueConstraint("user_id", "external_ref", name="uq_suggestion_external_ref"),
    )
    op.create_index(
        "ix_transaction_suggestions_user_status", "transaction_suggestions", ["user_id", "status"]
    )


def downgrade() -> None:
    op.drop_table("transaction_suggestions")
