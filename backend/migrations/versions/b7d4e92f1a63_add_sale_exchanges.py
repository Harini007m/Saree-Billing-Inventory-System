"""add sale exchanges (partial returns)

Revision ID: b7d4e92f1a63
Revises: 5ac4c9759a7a
Create Date: 2026-12-17 10:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b7d4e92f1a63"
down_revision: Union[str, None] = "5ac4c9759a7a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Existing bills predating the payments migration have no change value.
    op.execute("UPDATE sales SET change_paise = 0 WHERE change_paise IS NULL")

    op.add_column(
        "sales",
        sa.Column(
            "exchange_credit_paise",
            sa.BigInteger(),
            nullable=False,
            server_default="0",
        ),
    )
    op.alter_column(
        "sales", "change_paise", existing_type=sa.BigInteger(), nullable=False
    )

    op.create_table(
        "sale_exchanges",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("exchange_no", sa.String(length=32), nullable=False),
        sa.Column(
            "original_sale_id",
            sa.Integer(),
            sa.ForeignKey("sales.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "new_sale_id",
            sa.Integer(),
            sa.ForeignKey("sales.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column(
            "return_credit_paise", sa.BigInteger(), nullable=False, server_default="0"
        ),
        sa.Column("new_total_paise", sa.BigInteger(), nullable=False),
        sa.Column(
            "net_payable_paise", sa.BigInteger(), nullable=False, server_default="0"
        ),
        sa.Column(
            "created_by",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("exchange_no"),
    )
    op.create_index(
        "ix_sale_exchanges_exchange_no", "sale_exchanges", ["exchange_no"], unique=True
    )
    op.create_index(
        "ix_sale_exchanges_original_sale_id", "sale_exchanges", ["original_sale_id"]
    )
    op.create_index("ix_sale_exchanges_new_sale_id", "sale_exchanges", ["new_sale_id"])
    op.create_index("ix_sale_exchanges_created_at", "sale_exchanges", ["created_at"])

    op.create_table(
        "sale_exchange_items",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "exchange_id",
            sa.Integer(),
            sa.ForeignKey("sale_exchanges.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "sale_item_id",
            sa.Integer(),
            sa.ForeignKey("sale_items.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "category_id",
            sa.Integer(),
            sa.ForeignKey("categories.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "material_id",
            sa.Integer(),
            sa.ForeignKey("materials.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("category_name", sa.String(length=80), nullable=False),
        sa.Column("material_name", sa.String(length=80), nullable=False),
        sa.Column(
            "option_names", sa.String(length=255), nullable=False, server_default=""
        ),
        sa.Column("quantity", sa.Numeric(10, 2), nullable=False),
        sa.Column("unit", sa.String(length=20), nullable=False),
        sa.Column(
            "credit_paise", sa.BigInteger(), nullable=False, server_default="0"
        ),
    )
    op.create_index(
        "ix_sale_exchange_items_exchange_id", "sale_exchange_items", ["exchange_id"]
    )
    op.create_index(
        "ix_sale_exchange_items_sale_item_id", "sale_exchange_items", ["sale_item_id"]
    )


def downgrade() -> None:
    op.drop_index(
        "ix_sale_exchange_items_sale_item_id", table_name="sale_exchange_items"
    )
    op.drop_index(
        "ix_sale_exchange_items_exchange_id", table_name="sale_exchange_items"
    )
    op.drop_table("sale_exchange_items")

    op.drop_index("ix_sale_exchanges_created_at", table_name="sale_exchanges")
    op.drop_index("ix_sale_exchanges_new_sale_id", table_name="sale_exchanges")
    op.drop_index(
        "ix_sale_exchanges_original_sale_id", table_name="sale_exchanges"
    )
    op.drop_index("ix_sale_exchanges_exchange_no", table_name="sale_exchanges")
    op.drop_table("sale_exchanges")

    op.alter_column(
        "sales", "change_paise", existing_type=sa.BigInteger(), nullable=True
    )
    op.drop_column("sales", "exchange_credit_paise")
