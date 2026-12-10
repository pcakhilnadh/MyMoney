"""Members get only My Money; My Plate is for admins and owners

Revision ID: n5f6a7b8c9d0
Revises: m4e5f6a7b8c9
Create Date: 2026-12-10

"""
from typing import Sequence, Union

from alembic import op


revision: str = "n5f6a7b8c9d0"
down_revision: Union[str, Sequence[str], None] = "m4e5f6a7b8c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("DELETE FROM role_entitlements WHERE role = 'member' AND feature = 'plate'")


def downgrade() -> None:
    op.execute(
        "INSERT INTO role_entitlements (role, feature) SELECT 'member', 'plate'"
        " WHERE NOT EXISTS (SELECT 1 FROM role_entitlements"
        " WHERE role = 'member' AND feature = 'plate')"
    )
