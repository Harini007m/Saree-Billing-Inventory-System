"""add sale payments

Revision ID: 5ac4c9759a7a
Revises: 0001_initial
Create Date: 2026-12-16 11:30:44.850289
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "5ac4c9759a7a"
down_revision: Union[str, None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("sales", sa.Column("cash_received_paise", sa.BigInteger(), nullable=True))
    op.add_column("sales", sa.Column("change_paise", sa.BigInteger(), nullable=True))

    op.create_table(
        "sale_payments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "sale_id",
            sa.Integer(),
            sa.ForeignKey("sales.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("payment_mode", sa.String(length=16), nullable=False),
        sa.Column("amount_paise", sa.BigInteger(), nullable=False),
    )
    op.create_index("ix_sale_payments_sale_id", "sale_payments", ["sale_id"])

    op.execute(
        """
        INSERT INTO sale_payments (sale_id, payment_mode, amount_paise)
        SELECT id, 'cash', total_paise
        FROM sales
        """
    )


def downgrade() -> None:
    op.drop_index("ix_sale_payments_sale_id", table_name="sale_payments")
    op.drop_table("sale_payments")
    op.drop_column("sales", "change_paise")
    op.drop_column("sales", "cash_received_paise")
