"""Temario: temas para leer de cada materia (theory_topics).

Revision ID: b7e2c4d9a1f0
Revises: a1b2c3d4e5f6
"""
import sqlalchemy as sa
from alembic import op

revision = "b7e2c4d9a1f0"
down_revision = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "theory_topics",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("subject_id", sa.Integer(), sa.ForeignKey("theory_subjects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("body", sa.Text(), nullable=False, server_default=""),
        sa.Column("source", sa.String(length=160), nullable=False, server_default=""),
        sa.Column("read_on", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_theory_topics_subject", "theory_topics", ["subject_id", "position"])


def downgrade() -> None:
    op.drop_index("ix_theory_topics_subject", table_name="theory_topics")
    op.drop_table("theory_topics")
