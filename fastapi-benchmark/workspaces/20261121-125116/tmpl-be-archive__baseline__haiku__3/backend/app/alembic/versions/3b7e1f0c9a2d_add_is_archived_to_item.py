"""Add is_archived to Item

Revision ID: 3b7e1f0c9a2d
Revises: fe56fa70289e
Create Date: 2026-11-21 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '3b7e1f0c9a2d'
down_revision = 'fe56fa70289e'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        'item',
        sa.Column(
            'is_archived',
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
    )


def downgrade():
    op.drop_column('item', 'is_archived')
