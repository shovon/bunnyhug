"""Add archived to Item

Revision ID: 5e7f0c2d9a41
Revises: fe56fa70289e
Create Date: 2026-11-21 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '5e7f0c2d9a41'
down_revision = 'fe56fa70289e'
branch_labels = None
depends_on = None


def upgrade():
    # server_default so existing rows backfill to not-archived
    op.add_column('item', sa.Column('archived', sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade():
    op.drop_column('item', 'archived')
