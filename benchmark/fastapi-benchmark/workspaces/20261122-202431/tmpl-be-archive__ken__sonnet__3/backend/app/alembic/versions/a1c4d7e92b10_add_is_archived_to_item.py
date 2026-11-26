"""Add is_archived to Item

Revision ID: a1c4d7e92b10
Revises: fe56fa70289e
Create Date: 2026-11-22 20:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a1c4d7e92b10'
down_revision = 'fe56fa70289e'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        'item',
        sa.Column('is_archived', sa.Boolean(), server_default='false', nullable=False),
    )


def downgrade():
    op.drop_column('item', 'is_archived')
