"""Meals logged by AI assistants: who added them, and no weight when it isn't known

Revision ID: s0e1f2a3b4c5
Revises: r9d0e1f2a3b4
Create Date: 2026-12-31

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "s0e1f2a3b4c5"
down_revision: Union[str, Sequence[str], None] = "r9d0e1f2a3b4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("user_meal_log", sa.Column("added_by", sa.String(), nullable=True))
    op.alter_column("user_meal_log", "weight_g", existing_type=sa.Numeric(12, 3), nullable=True)


def downgrade() -> None:
    # Fails while meals without a weight exist, rather than inventing one.
    op.alter_column("user_meal_log", "weight_g", existing_type=sa.Numeric(12, 3), nullable=False)
    op.drop_column("user_meal_log", "added_by")
