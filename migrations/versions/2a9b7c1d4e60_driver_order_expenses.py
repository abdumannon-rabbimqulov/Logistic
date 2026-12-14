"""Add driver order expenses."""

from alembic import op
import sqlalchemy as sa

revision = "2a9b7c1d4e60"
down_revision = "e7b4cf902a61"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "driver_order_expenses",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("driver_id", sa.Integer(), sa.ForeignKey("drivers.id"), nullable=False),
        sa.Column("order_id", sa.Integer(), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("category", sa.String(20), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("incurred_on", sa.Date(), nullable=False),
        sa.Column("note", sa.String(300)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("cancelled_at", sa.DateTime(timezone=True)),
        sa.Column("history", sa.JSON(), nullable=False),
        sa.CheckConstraint("amount > 0", name="ck_driver_order_expense_positive"),
    )
    op.create_index(
        "ix_driver_order_expenses_driver_order", "driver_order_expenses", ["driver_id", "order_id"]
    )


def downgrade():
    op.drop_table("driver_order_expenses")
