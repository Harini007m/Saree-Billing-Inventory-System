from datetime import datetime
from sqlalchemy import Boolean, DateTime, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.extensions import db
from app.models.base import utcnow


class User(db.Model):
    """Application user with Owner or Staff role."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="staff")
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )


class ShopSettings(db.Model):
    """Singleton shop configuration for invoice header, GST, and stock policies."""

    __tablename__ = "shop_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    shop_name: Mapped[str] = mapped_column(String(160), nullable=False, default="VEERAS Sarees")
    address: Mapped[str] = mapped_column(Text, nullable=False, default="")
    phone: Mapped[str] = mapped_column(String(20), nullable=False, default="")
    gstin: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    gst_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    default_gst_rate_bps: Mapped[int] = mapped_column(Integer, nullable=False, default=500)
    gst_inclusive: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    allow_negative_stock: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    default_low_stock_threshold: Mapped[float] = mapped_column(
        Numeric(10, 2), nullable=False, default=5.00
    )
    invoice_footer: Mapped[str] = mapped_column(
        String(255), nullable=False, default="Thank you for shopping with VEERAS Sarees!"
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )
