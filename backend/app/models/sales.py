from datetime import datetime
from decimal import Decimal
from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    Sequence,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.extensions import db
from app.models.base import utcnow

bill_no_seq = Sequence("bill_no_seq", start=1, increment=1)


class Inventory(db.Model):
    """Category + material level approximate stock balance."""

    __tablename__ = "inventory"
    __table_args__ = (
        UniqueConstraint("category_id", "material_id", name="uq_inventory_category_material"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    category_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("categories.id", ondelete="RESTRICT"), nullable=False
    )
    material_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("materials.id", ondelete="RESTRICT"), nullable=False
    )
    quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    unit: Mapped[str] = mapped_column(String(20), nullable=False, default="piece")
    low_stock_threshold: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=Decimal("5.00")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    category = relationship("Category")
    material = relationship("Material")
    movements = relationship(
        "StockMovement", back_populates="inventory", order_by="StockMovement.created_at.desc()"
    )


class Sale(db.Model):
    """Invoice header with server-computed totals, discount, GST snapshot, and void status."""

    __tablename__ = "sales"
    __table_args__ = (
        Index("ix_sales_created_at", "created_at"),
        Index("ix_sales_status_created_at", "status", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    bill_no: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    customer_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("customers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    customer_name_snapshot: Mapped[str] = mapped_column(String(120), nullable=False, default="Walk-in")
    customer_phone_snapshot: Mapped[str | None] = mapped_column(String(15), nullable=True)

    subtotal_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    discount_type: Mapped[str] = mapped_column(String(16), nullable=False, default="none")
    discount_value: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00")
    )
    discount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)

    taxable_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    gst_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    gst_rate_bps: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    gst_inclusive: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    gst_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)

    total_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    exchange_credit_paise: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0
    )
    cash_received_paise: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    change_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="saved")
    void_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    voided_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    created_by: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    customer = relationship("Customer", back_populates="sales")
    creator = relationship("User", foreign_keys=[created_by])
    voider = relationship("User", foreign_keys=[voided_by])
    items = relationship(
        "SaleItem", back_populates="sale", cascade="all, delete-orphan", order_by="SaleItem.id"
    )
    payments = relationship(
        "SalePayment", back_populates="sale", cascade="all, delete-orphan", order_by="SalePayment.id"
    )


class SaleItem(db.Model):
    """Immutable snapshot of a billed line item."""

    __tablename__ = "sale_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sale_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sales.id", ondelete="CASCADE"), nullable=False, index=True
    )
    category_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("categories.id", ondelete="SET NULL"), nullable=True
    )
    material_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("materials.id", ondelete="SET NULL"), nullable=True
    )
    category_name: Mapped[str] = mapped_column(String(80), nullable=False)
    material_name: Mapped[str] = mapped_column(String(80), nullable=False)
    option_names: Mapped[str] = mapped_column(String(255), nullable=False, default="")

    quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=Decimal("1.00"))
    unit: Mapped[str] = mapped_column(String(20), nullable=False, default="piece")
    rate_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    estimated_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    deduct_stock: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    sale = relationship("Sale", back_populates="items")


class SalePayment(db.Model):
    """Split payment lines for a sale."""

    __tablename__ = "sale_payments"
    __table_args__ = (Index("ix_sale_payments_sale_id", "sale_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sale_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sales.id", ondelete="CASCADE"), nullable=False
    )
    payment_mode: Mapped[str] = mapped_column(String(16), nullable=False)
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)

    sale = relationship("Sale", back_populates="payments")


class SaleExchange(db.Model):
    """Record of a partial return against an original bill and its replacement bill."""

    __tablename__ = "sale_exchanges"
    __table_args__ = (
        Index("ix_sale_exchanges_original_sale_id", "original_sale_id"),
        Index("ix_sale_exchanges_new_sale_id", "new_sale_id"),
        Index("ix_sale_exchanges_created_at", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    exchange_no: Mapped[str] = mapped_column(
        String(32), unique=True, nullable=False, index=True
    )
    original_sale_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sales.id", ondelete="RESTRICT"), nullable=False
    )
    new_sale_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sales.id", ondelete="RESTRICT"), nullable=False
    )
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    return_credit_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    new_total_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    net_payable_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    created_by: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    original_sale = relationship("Sale", foreign_keys=[original_sale_id])
    new_sale = relationship("Sale", foreign_keys=[new_sale_id])
    creator = relationship("User")
    items = relationship(
        "SaleExchangeItem",
        back_populates="exchange",
        cascade="all, delete-orphan",
        order_by="SaleExchangeItem.id",
    )


class SaleExchangeItem(db.Model):
    """Snapshot of a returned line item and the credit it generated."""

    __tablename__ = "sale_exchange_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    exchange_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sale_exchanges.id", ondelete="CASCADE"), nullable=False, index=True
    )
    sale_item_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sale_items.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    category_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("categories.id", ondelete="SET NULL"), nullable=True
    )
    material_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("materials.id", ondelete="SET NULL"), nullable=True
    )
    category_name: Mapped[str] = mapped_column(String(80), nullable=False)
    material_name: Mapped[str] = mapped_column(String(80), nullable=False)
    option_names: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=Decimal("1.00")
    )
    unit: Mapped[str] = mapped_column(String(20), nullable=False, default="piece")
    credit_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)

    exchange = relationship("SaleExchange", back_populates="items")
    sale_item = relationship("SaleItem")


class StockMovement(db.Model):
    """Append-only audit log of inventory changes."""

    __tablename__ = "stock_movements"
    __table_args__ = (Index("ix_stock_movements_inv_created", "inventory_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    inventory_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("inventory.id", ondelete="RESTRICT"), nullable=False
    )
    delta: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    balance_after: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    reason: Mapped[str] = mapped_column(String(24), nullable=False)
    sale_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("sales.id", ondelete="SET NULL"), nullable=True
    )
    note: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    created_by: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    inventory = relationship("Inventory", back_populates="movements")
    creator = relationship("User")
    sale = relationship("Sale")
