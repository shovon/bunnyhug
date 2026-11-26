"""Add is_archived to Item

Revision ID: a7b3c9d1e2f4
Revises: fe56fa70289e
Create Date: 2026-11-21 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a7b3c9d1e2f4'
down_revision = 'fe56fa70289e'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        'item',
        sa.Column('is_archived', sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index(op.f('ix_item_is_archived'), 'item', ['is_archived'], unique=False)


def downgrade():
    op.drop_index(op.f('ix_item_is_archived'), table_name='item')
    op.drop_column('item', 'is_archived')
