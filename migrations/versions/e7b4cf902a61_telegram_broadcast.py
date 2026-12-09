"""Add Telegram announcement schedules and delivery queue."""

import sqlalchemy as sa
from alembic import op

revision = "e7b4cf902a61"
down_revision = "c9e8a1b47f62"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "telegram_targets",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("chat_id", sa.String(20), unique=True, nullable=False),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("times", sa.JSON, nullable=False),
        sa.Column("next_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_telegram_targets_next_at", "telegram_targets", ["next_at"])
    op.create_table(
        "telegram_deliveries",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("target_id", sa.Integer, sa.ForeignKey("telegram_targets.id"), nullable=False),
        sa.Column("chat_id", sa.String(20), nullable=False),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("request_key", sa.String(36)),
        sa.Column("scheduled_at", sa.DateTime(timezone=True)),
        sa.Column("available_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("state", sa.String(16), nullable=False),
        sa.Column("detail", sa.String(200)),
        sa.Column("attempts", sa.Integer, nullable=False),
        sa.Column("message_id", sa.Integer),
        sa.UniqueConstraint("target_id", "request_key"),
        sa.UniqueConstraint("target_id", "scheduled_at"),
        sa.CheckConstraint("state in ('queued', 'sending', 'sent', 'failed', 'unknown')"),
    )
    op.create_index("ix_telegram_deliveries_target_id", "telegram_deliveries", ["target_id"])
    op.create_index("ix_telegram_deliveries_available_at", "telegram_deliveries", ["available_at"])


def downgrade():
    op.drop_table("telegram_deliveries")
    op.drop_table("telegram_targets")
