"""Members get My Food and My Plate too

Revision ID: r9d0e1f2a3b4
Revises: q8c9d0e1f2a3
Create Date: 2026-12-31

"""
from typing import Sequence, Union

from alembic import op


revision: str = "r9d0e1f2a3b4"
down_revision: Union[str, Sequence[str], None] = "q8c9d0e1f2a3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    for feature in ("food", "plate"):
        op.execute(
            f"INSERT INTO role_entitlements (role, feature) SELECT 'member', '{feature}'"
            " WHERE NOT EXISTS (SELECT 1 FROM role_entitlements"
            f" WHERE role = 'member' AND feature = '{feature}')"
        )


def downgrade() -> None:
    op.execute(
        "DELETE FROM role_entitlements WHERE role = 'member' AND feature IN ('food', 'plate')"
    )
