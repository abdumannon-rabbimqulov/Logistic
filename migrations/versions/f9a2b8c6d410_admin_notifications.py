"""Admin announcements, private inbox and persistent Telegram delivery queue."""
from alembic import op
import sqlalchemy as sa

revision = "f9a2b8c6d410"
down_revision = "2a9b7c1d4e60"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "notification_campaigns",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("request_key", sa.String(36), nullable=False, unique=True),
        sa.Column("created_by", sa.BigInteger, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("audience", sa.String(12), nullable=False),
        sa.Column("target_user_id", sa.BigInteger),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("audience in ('all', 'sender', 'driver', 'user')", name="ck_notification_audience"),
    )
    op.create_table(
        "notification_recipients",
        sa.Column("campaign_id", sa.Integer, sa.ForeignKey("notification_campaigns.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.BigInteger, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("read_at", sa.DateTime(timezone=True)),
        sa.Column("state", sa.String(16), nullable=False),
        sa.Column("available_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer, nullable=False),
        sa.Column("message_id", sa.Integer),
        sa.Column("detail", sa.String(200)),
        sa.CheckConstraint("state in ('queued', 'sending', 'sent', 'failed', 'unknown')", name="ck_notification_delivery_state"),
    )
    op.create_index("ix_notification_recipient_inbox", "notification_recipients", ["user_id", "read_at", "campaign_id"])
    op.create_index("ix_notification_recipient_queue", "notification_recipients", ["state", "available_at"])


def downgrade():
    op.drop_table("notification_recipients")
    op.drop_table("notification_campaigns")
