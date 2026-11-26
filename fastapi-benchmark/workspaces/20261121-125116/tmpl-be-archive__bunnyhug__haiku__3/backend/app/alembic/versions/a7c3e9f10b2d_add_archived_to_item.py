"""Add archived to Item

Revision ID: a7c3e9f10b2d
Revises: fe56fa70289e
Create Date: 2026-11-21 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a7c3e9f10b2d'
down_revision = 'fe56fa70289e'
branch_labels = None
depends_on = None


def upgrade():
    # server_default backfills existing rows as not archived before NOT NULL applies.
    op.add_column(
        'item',
        sa.Column('archived', sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade():
    op.drop_column('item', 'archived')
