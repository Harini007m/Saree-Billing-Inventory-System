from datetime import datetime
from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.extensions import db
from app.models.base import utcnow


class Customer(db.Model):
    """Shop customer keyed optionally by unique 10-digit phone number."""

    __tablename__ = "customers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(15), unique=True, nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    sales = relationship("Sale", back_populates="customer", lazy="select")


class Category(db.Model):
    """Configurable top-level item category (Saree, Fabric, Other)."""

    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="saree")
    default_unit: Mapped[str] = mapped_column(String(20), nullable=False, default="piece")
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    materials = relationship(
        "Material", back_populates="category", order_by="Material.name", lazy="select"
    )
    options = relationship(
        "ItemOption", back_populates="category", order_by="ItemOption.name", lazy="select"
    )


class Material(db.Model):
    """Configurable material under a category with default estimate/rate."""

    __tablename__ = "materials"
    __table_args__ = (UniqueConstraint("category_id", "name", name="uq_material_category_name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    category_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("categories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    default_price_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    default_rate_per_metre_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    track_stock: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    category = relationship("Category", back_populates="materials")


class ItemOption(db.Model):
    """Configurable usage/style option under a category (Regular wear, Party wear, etc.)."""

    __tablename__ = "item_options"
    __table_args__ = (UniqueConstraint("category_id", "name", name="uq_option_category_name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    category_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("categories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    category = relationship("Category", back_populates="options")
