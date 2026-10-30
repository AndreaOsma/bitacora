"""Días de vuelo previsto: marcas para avisar la víspera si el tiempo pinta mal.

Revision ID: d4f7a2c8e1b3
Revises: c3a9e1f7b2d4
"""
import sqlalchemy as sa
from alembic import op

revision = "d4f7a2c8e1b3"
down_revision = "c3a9e1f7b2d4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "flight_days",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("date", sa.Date(), nullable=False, unique=True),
    )


def downgrade() -> None:
    op.drop_table("flight_days")
