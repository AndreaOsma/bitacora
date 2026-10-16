"""learn_game: racha, XP, misiones y camino de Teoría

Revision ID: a1b2c3d4e5f6
Revises: 3cf23adc1285
Create Date: 2026-10-13 17:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, None] = "3cf23adc1285"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "learn_days",
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("xp", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("questions", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("correct", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("best_combo", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("lessons", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("perfect_lessons", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("exams", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("checklists", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("flown", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("claimed", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("frozen", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.PrimaryKeyConstraint("date"),
    )
    op.create_table(
        "learn_profile",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("gems", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("streak_freezes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_settled", sa.Date(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "learn_blocks",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("subject_id", sa.Integer(), nullable=False),
        sa.Column("block", sa.Integer(), nullable=False),
        sa.Column("runs", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("best_ratio", sa.Float(), nullable=True),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["subject_id"], ["theory_subjects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("subject_id", "block"),
    )
    with op.batch_alter_table("theory_subjects") as batch:
        batch.add_column(sa.Column("badge_claimed", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("theory_subjects") as batch:
        batch.drop_column("badge_claimed")
    op.drop_table("learn_blocks")
    op.drop_table("learn_profile")
    op.drop_table("learn_days")
