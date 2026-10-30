"""Coste de la hora: precio por hora en el avión, coste en el vuelo y gasto enlazado al vuelo.

Revision ID: c3a9e1f7b2d4
Revises: b7e2c4d9a1f0
"""
import sqlalchemy as sa
from alembic import op

revision = "c3a9e1f7b2d4"
down_revision = "b7e2c4d9a1f0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("aircraft") as b:
        b.add_column(sa.Column("hourly_rate_eur", sa.Float(), nullable=True))
    with op.batch_alter_table("flights") as b:
        b.add_column(sa.Column("cost_eur", sa.Float(), nullable=True))
    with op.batch_alter_table("expenses") as b:
        b.add_column(sa.Column("flight_id", sa.Integer(), nullable=True))
        b.create_foreign_key("fk_expenses_flight", "flights", ["flight_id"], ["id"], ondelete="CASCADE")
        b.create_index("ix_expenses_flight_id", ["flight_id"])


def downgrade() -> None:
    with op.batch_alter_table("expenses") as b:
        b.drop_index("ix_expenses_flight_id")
        b.drop_constraint("fk_expenses_flight", type_="foreignkey")
        b.drop_column("flight_id")
    with op.batch_alter_table("flights") as b:
        b.drop_column("cost_eur")
    with op.batch_alter_table("aircraft") as b:
        b.drop_column("hourly_rate_eur")
