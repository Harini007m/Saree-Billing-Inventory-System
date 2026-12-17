from decimal import Decimal
from typing import Literal
from pydantic import BaseModel, Field, field_validator


def parse_json(model_cls: type[BaseModel], data: dict | None) -> BaseModel:
    """Validate incoming JSON dict against a Pydantic model or raise ValidationError."""
    from pydantic import ValidationError as PydanticValidationError
    from app.services.errors import ValidationError

    if data is None or not isinstance(data, dict):
        raise ValidationError("Request body must be a JSON object.")
    try:
        return model_cls.model_validate(data)
    except PydanticValidationError as exc:
        raise ValidationError("Invalid request data.", details=exc.errors()) from exc


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class CategoryInput(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    kind: Literal["saree", "fabric", "other"] = "saree"
    default_unit: Literal["piece", "metre", "cm"] = "piece"
    sort_order: int = 0
    active: bool = True


class MaterialInput(BaseModel):
    category_id: int
    name: str = Field(min_length=1, max_length=80)
    default_price_paise: int = Field(default=0, ge=0)
    default_rate_per_metre_paise: int = Field(default=0, ge=0)
    track_stock: bool = True
    active: bool = True


class OptionInput(BaseModel):
    category_id: int
    name: str = Field(min_length=1, max_length=80)
    active: bool = True


class SaleItemInput(BaseModel):
    category_id: int
    material_id: int
    option_ids: list[int] = Field(default_factory=list)
    option_names: str | None = None
    quantity: Decimal = Field(default=Decimal("1.00"), gt=0)
    unit: Literal["piece", "metre", "cm"] | None = None
    rate_paise: int | None = Field(default=None, ge=0)
    amount_paise: int | None = Field(default=None, gt=0)
    deduct_stock: bool | None = None


class PaymentInput(BaseModel):
    mode: Literal["cash", "upi", "card", "credit"]
    amount_paise: int = Field(gt=0)


class CreateSaleInput(BaseModel):
    idempotency_key: str | None = Field(default=None, max_length=64)
    customer_name: str | None = Field(default=None, max_length=120)
    customer_phone: str | None = Field(default=None, max_length=15)
    items: list[SaleItemInput] = Field(min_length=1)
    payments: list[PaymentInput] = Field(min_length=1)
    cash_received_paise: int | None = Field(default=None, ge=0)
    discount_type: Literal["none", "flat", "percent"] = "none"
    discount_value: Decimal = Field(default=Decimal("0.00"), ge=0)
    gst_enabled: bool | None = None
    gst_rate_bps: int | None = Field(default=None, ge=0, le=10000)
    gst_inclusive: bool | None = None


class VoidSaleInput(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class ReturnItemInput(BaseModel):
    """A line from the original bill being returned, with the returned quantity."""

    sale_item_id: int
    quantity: Decimal = Field(default=Decimal("1.00"), gt=0)


class CreateExchangeInput(BaseModel):
    """Partial return + replacement bill. Payments cover only the net payable."""

    return_items: list[ReturnItemInput] = Field(min_length=1)
    items: list[SaleItemInput] = Field(min_length=1)
    payments: list[PaymentInput] = Field(default_factory=list)
    cash_received_paise: int | None = Field(default=None, ge=0)
    reason: str | None = Field(default=None, max_length=500)
    discount_type: Literal["none", "flat", "percent"] = "none"
    discount_value: Decimal = Field(default=Decimal("0.00"), ge=0)
    gst_enabled: bool | None = None
    gst_rate_bps: int | None = Field(default=None, ge=0, le=10000)
    gst_inclusive: bool | None = None


class CustomerInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(pattern=r"^\d{10}$")


class StockAdjustInput(BaseModel):
    category_id: int
    material_id: int
    mode: Literal["add", "correct"]
    quantity: Decimal = Field(ge=0)
    note: str = Field(min_length=1, max_length=255)
    low_stock_threshold: Decimal | None = Field(default=None, ge=0)


class ShopSettingsInput(BaseModel):
    shop_name: str = Field(min_length=1, max_length=160)
    address: str = Field(default="", max_length=500)
    phone: str = Field(default="", max_length=20)
    gstin: str = Field(default="", max_length=32)
    gst_enabled: bool = True
    default_gst_rate_bps: int = Field(default=500, ge=0, le=10000)
    gst_inclusive: bool = False
    allow_negative_stock: bool = False
    default_low_stock_threshold: Decimal = Field(default=Decimal("5.00"), ge=0)
    invoice_footer: str = Field(default="", max_length=255)


class UserCreateInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=4, max_length=128)
    role: Literal["owner", "staff"] = "staff"
    active: bool = True

    @field_validator("username")
    @classmethod
    def clean_username(cls, v: str) -> str:
        return v.strip().lower()


class UserUpdateInput(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    password: str | None = Field(default=None, min_length=4, max_length=128)
    role: Literal["owner", "staff"] | None = None
    active: bool | None = None
