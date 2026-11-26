"""Add archived to Item

Revision ID: 3b9f0c1d7a52
Revises: fe56fa70289e
Create Date: 2026-11-22 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '3b9f0c1d7a52'
down_revision = 'fe56fa70289e'
branch_labels = None
depends_on = None


def upgrade():
    # server_default backfills existing rows as not archived
    op.add_column(
        'item',
        sa.Column('archived', sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade():
    op.drop_column('item', 'archived')
