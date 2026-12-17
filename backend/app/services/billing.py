import re
from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import func

from app.extensions import db
from app.metrics import (
    BILLING_ERRORS_TOTAL,
    BILLS_CREATED_TOTAL,
    BILLS_VOIDED_TOTAL,
    DISCOUNT_PAISE_TOTAL,
    EXCHANGES_CREATED_TOTAL,
    GST_PAISE_TOTAL,
    REVENUE_PAISE_TOTAL,
    STOCK_DEDUCTIONS_TOTAL,
)
from app.models import (
    Category,
    Customer,
    ItemOption,
    Material,
    Sale,
    SaleExchange,
    SaleExchangeItem,
    SaleItem,
    SalePayment,
    ShopSettings,
    bill_no_seq,
)
from app.models.base import utcnow
from app.services.errors import ConflictError, NotFoundError, ValidationError
from app.services.inventory import (
    deduct_for_sale,
    restore_returned_stock,
    reverse_sale_stock,
)

PHONE_RE = re.compile(r"^\d{10}$")


def round_paise(value: Decimal) -> int:
    """Round a Decimal paise value half-up to an integer."""
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


@dataclass(frozen=True)
class ComputedLine:
    rate_paise: int
    estimated_paise: int
    amount_paise: int


@dataclass(frozen=True)
class ComputedBillTotals:
    subtotal_paise: int
    discount_paise: int
    taxable_paise: int
    gst_paise: int
    total_paise: int


def compute_line_amounts(
    category_kind: str,
    quantity: Decimal,
    unit: str,
    default_price_paise: int,
    default_rate_per_metre_paise: int,
    rate_paise: int | None = None,
    amount_paise: int | None = None,
) -> ComputedLine:
    """
    Compute estimated and final selling amount in integer paise for a bill item.

    Fabric (or metre/cm units) converts cm -> metres (dividing by 100) and multiplies
    by the per-metre rate. Piece items multiply quantity by unit rate.
    """
    if quantity <= Decimal("0"):
        raise ValidationError("Item quantity/length must be greater than zero.")
    if unit not in ("piece", "metre", "cm"):
        raise ValidationError("Unit must be 'piece', 'metre', or 'cm'.")

    if category_kind == "fabric" or unit in ("metre", "cm"):
        effective_rate = (
            rate_paise if rate_paise is not None else default_rate_per_metre_paise
        )
        if effective_rate < 0:
            raise ValidationError("Rate cannot be negative.")
        if unit == "cm":
            length_metres = quantity / Decimal("100")
            estimated = round_paise(length_metres * Decimal(effective_rate))
        else:
            estimated = round_paise(quantity * Decimal(effective_rate))
    else:
        effective_rate = rate_paise if rate_paise is not None else default_price_paise
        if effective_rate < 0:
            raise ValidationError("Price cannot be negative.")
        estimated = round_paise(quantity * Decimal(effective_rate))

    final_amount = estimated if amount_paise is None else int(amount_paise)
    if final_amount <= 0:
        raise ValidationError("Item selling amount must be greater than zero.")

    return ComputedLine(
        rate_paise=int(effective_rate),
        estimated_paise=estimated,
        amount_paise=final_amount,
    )


def compute_bill_totals(
    subtotal_paise: int,
    discount_type: str,
    discount_value: Decimal,
    gst_enabled: bool,
    gst_rate_bps: int,
    gst_inclusive: bool,
) -> ComputedBillTotals:
    """Compute discount, taxable base, configurable GST, and final total in integer paise."""
    if subtotal_paise <= 0:
        raise ValidationError("Bill subtotal must be greater than zero.")

    if discount_type == "none":
        discount_paise = 0
    elif discount_type == "flat":
        if discount_value < Decimal("0"):
            raise ValidationError("Discount cannot be negative.")
        # discount_value is entered in rupees (supports decimals up to paise)
        discount_paise = round_paise(discount_value * Decimal("100"))
    elif discount_type == "percent":
        if discount_value < Decimal("0") or discount_value > Decimal("100"):
            raise ValidationError("Percentage discount must be between 0 and 100.")
        discount_paise = round_paise(
            Decimal(subtotal_paise) * discount_value / Decimal("100")
        )
    else:
        raise ValidationError("Discount type must be 'none', 'flat', or 'percent'.")

    if discount_paise > subtotal_paise:
        raise ValidationError("Discount cannot exceed the bill subtotal.")

    net_after_discount = subtotal_paise - discount_paise

    if not gst_enabled or gst_rate_bps <= 0:
        return ComputedBillTotals(
            subtotal_paise=subtotal_paise,
            discount_paise=discount_paise,
            taxable_paise=net_after_discount,
            gst_paise=0,
            total_paise=net_after_discount,
        )

    if gst_rate_bps > 10000:
        raise ValidationError("GST rate cannot exceed 100%.")

    if gst_inclusive:
        total_paise = net_after_discount
        taxable_paise = round_paise(
            Decimal(total_paise) * Decimal("10000") / Decimal(10000 + gst_rate_bps)
        )
        gst_paise = total_paise - taxable_paise
    else:
        taxable_paise = net_after_discount
        gst_paise = round_paise(
            Decimal(taxable_paise) * Decimal(gst_rate_bps) / Decimal("10000")
        )
        total_paise = taxable_paise + gst_paise

    return ComputedBillTotals(
        subtotal_paise=subtotal_paise,
        discount_paise=discount_paise,
        taxable_paise=taxable_paise,
        gst_paise=gst_paise,
        total_paise=total_paise,
    )


def _next_bill_no() -> str:
    """Generate the next sequential bill number (SB-000001)."""
    dialect = db.session.bind.dialect.name if db.session.bind else "sqlite"
    if dialect == "postgresql":
        seq_val = db.session.execute(bill_no_seq)
    else:
        max_id = db.session.scalar(db.select(func.coalesce(func.max(Sale.id), 0)))
        seq_val = int(max_id) + 1
    return f"SB-{int(seq_val):06d}"


def _resolve_customer(
    customer_name: str | None, customer_phone: str | None
) -> tuple[Customer | None, str, str | None]:
    """Validate optional 10-digit phone and lookup/create customer record."""
    clean_name = (customer_name or "").strip()
    clean_phone = (customer_phone or "").strip() or None

    if clean_phone is not None:
        if not PHONE_RE.match(clean_phone):
            raise ValidationError("Phone number must be exactly 10 digits.")
        customer = db.session.scalar(
            db.select(Customer).where(Customer.phone == clean_phone)
        )
        if customer is None:
            customer = Customer(name=clean_name or "Customer", phone=clean_phone)
            db.session.add(customer)
            db.session.flush()
        elif clean_name and customer.name != clean_name:
            customer.name = clean_name
        return customer, customer.name, customer.phone

    return None, (clean_name or "Walk-in"), None


def _build_sale_items(
    items_in: list[dict],
) -> tuple[list[SaleItem], list[tuple[Category, Material, Decimal, str]], int]:
    """Validate and snapshot bill lines; return items, stock deductions, and subtotal."""
    sale_items: list[SaleItem] = []
    deduction_requests: list[tuple[Category, Material, Decimal, str]] = []
    subtotal_paise = 0

    for item in items_in:
        category = db.session.get(Category, item["category_id"])
        material = db.session.get(Material, item["material_id"])
        if not category or not material or material.category_id != category.id:
            raise NotFoundError("Selected category or material was not found.")

        option_ids = item.get("option_ids") or []
        option_names = ""
        if option_ids:
            opts = db.session.scalars(
                db.select(ItemOption)
                .where(ItemOption.id.in_(option_ids), ItemOption.category_id == category.id)
                .order_by(ItemOption.name)
            ).all()
            if len(opts) != len(set(option_ids)):
                raise ValidationError("One or more selected options are invalid for this category.")
            option_names = ", ".join(o.name for o in opts)
        elif item.get("option_names"):
            option_names = str(item["option_names"]).strip()

        qty = Decimal(str(item.get("quantity", "1")))
        unit = item.get("unit") or category.default_unit
        computed = compute_line_amounts(
            category_kind=category.kind,
            quantity=qty,
            unit=unit,
            default_price_paise=material.default_price_paise,
            default_rate_per_metre_paise=material.default_rate_per_metre_paise,
            rate_paise=item.get("rate_paise"),
            amount_paise=item.get("amount_paise"),
        )

        deduct_flag = item.get("deduct_stock")
        if deduct_flag is None:
            deduct_flag = bool(material.track_stock)
        else:
            deduct_flag = bool(deduct_flag)

        subtotal_paise += computed.amount_paise
        sale_items.append(
            SaleItem(
                category_id=category.id,
                material_id=material.id,
                category_name=category.name,
                material_name=material.name,
                option_names=option_names,
                quantity=qty,
                unit=unit,
                rate_paise=computed.rate_paise,
                estimated_paise=computed.estimated_paise,
                amount_paise=computed.amount_paise,
                deduct_stock=deduct_flag,
            )
        )
        if deduct_flag:
            deduction_requests.append((category, material, qty, unit))

    return sale_items, deduction_requests, subtotal_paise


def _next_exchange_no() -> str:
    """Generate the next sequential exchange number (EX-000001)."""
    max_id = db.session.scalar(db.select(func.coalesce(func.max(SaleExchange.id), 0)))
    return f"EX-{int(max_id or 0) + 1:06d}"


def create_sale(payload: dict, user_id: int) -> tuple[Sale, list[dict], bool]:
    """
    Create a bill, snapshot line items, and deduct stock in one atomic transaction.

    Returns (sale, warnings, deduplicated).
    """
    idem_key = (payload.get("idempotency_key") or "").strip() or None
    if idem_key:
        existing = db.session.scalar(
            db.select(Sale).where(Sale.idempotency_key == idem_key)
        )
        if existing is not None:
            return existing, [], True

    items_in = payload.get("items") or []
    if not items_in:
        raise ValidationError("At least one item is required to generate a bill.")

    payments_in = payload.get("payments") or []
    if not payments_in:
        raise ValidationError("At least one payment method is required.")

    settings = db.session.get(ShopSettings, 1)
    if settings is None:
        settings = ShopSettings(id=1)
        db.session.add(settings)
        db.session.flush()

    customer, cust_name_snap, cust_phone_snap = _resolve_customer(
        payload.get("customer_name"), payload.get("customer_phone")
    )

    sale_items, deduction_requests, subtotal_paise = _build_sale_items(items_in)

    discount_type = payload.get("discount_type") or "none"
    discount_value = Decimal(str(payload.get("discount_value", "0")))
    gst_enabled = (
        bool(payload["gst_enabled"])
        if payload.get("gst_enabled") is not None
        else bool(settings.gst_enabled)
    )
    gst_rate_bps = (
        int(payload["gst_rate_bps"])
        if payload.get("gst_rate_bps") is not None
        else int(settings.default_gst_rate_bps)
    )
    gst_inclusive = (
        bool(payload["gst_inclusive"])
        if payload.get("gst_inclusive") is not None
        else bool(settings.gst_inclusive)
    )

    totals = compute_bill_totals(
        subtotal_paise=subtotal_paise,
        discount_type=discount_type,
        discount_value=discount_value,
        gst_enabled=gst_enabled,
        gst_rate_bps=gst_rate_bps,
        gst_inclusive=gst_inclusive,
    )

    # validate payments
    allowed_modes = {"cash", "upi", "card", "credit"}
    payments_sum = 0
    cash_sum = 0
    for p in payments_in:
        mode = str(p.get("mode") or "").strip().lower()
        amt = int(p.get("amount_paise") or 0)
        if mode not in allowed_modes:
            raise ValidationError("Payment mode must be cash, upi, card, or credit.")
        if amt <= 0:
            raise ValidationError("Each payment amount must be greater than zero.")
        payments_sum += amt
        if mode == "cash":
            cash_sum += amt
    if payments_sum != totals.total_paise:
        raise ValidationError("Payment amounts must add up to the bill total.")

    cash_received_paise = payload.get("cash_received_paise")
    change_paise = 0
    if cash_sum > 0:
        if cash_received_paise is None:
            raise ValidationError("Cash received amount is required when cash is used.")
        cash_received_paise = int(cash_received_paise)
        if cash_received_paise < cash_sum:
            raise ValidationError("Cash received cannot be less than cash portion.")
        change_paise = cash_received_paise - cash_sum
    else:
        cash_received_paise = None
        change_paise = 0

    sale = Sale(
        bill_no=_next_bill_no(),
        idempotency_key=idem_key,
        customer_id=customer.id if customer else None,
        customer_name_snapshot=cust_name_snap,
        customer_phone_snapshot=cust_phone_snap,
        subtotal_paise=totals.subtotal_paise,
        discount_type=discount_type,
        discount_value=discount_value,
        discount_paise=totals.discount_paise,
        taxable_paise=totals.taxable_paise,
        gst_enabled=gst_enabled,
        gst_rate_bps=gst_rate_bps if gst_enabled else 0,
        gst_inclusive=gst_inclusive,
        gst_paise=totals.gst_paise,
        total_paise=totals.total_paise,
        cash_received_paise=cash_received_paise,
        change_paise=change_paise,
        status="saved",
        created_by=user_id,
        items=sale_items,
    )
    db.session.add(sale)
    db.session.flush()

    for p in payments_in:
        db.session.add(
            SalePayment(
                sale_id=sale.id,
                payment_mode=str(p.get("mode") or "").strip().lower(),
                amount_paise=int(p.get("amount_paise") or 0),
            )
        )

    try:
        warnings = deduct_for_sale(sale, deduction_requests, settings, user_id)
        db.session.commit()
    except Exception:
        db.session.rollback()
        BILLING_ERRORS_TOTAL.inc()
        raise

    BILLS_CREATED_TOTAL.inc()
    REVENUE_PAISE_TOTAL.inc(totals.total_paise)
    if totals.discount_paise > 0:
        DISCOUNT_PAISE_TOTAL.inc(totals.discount_paise)
    if totals.gst_paise > 0:
        GST_PAISE_TOTAL.inc(totals.gst_paise)
    for _cat, mat, _qty, _unit in deduction_requests:
        STOCK_DEDUCTIONS_TOTAL.labels(material=mat.name).inc()

    return sale, warnings, False


def void_sale(sale_id: int, reason: str, user_id: int) -> Sale:
    """Void a saved bill and atomically reverse all associated stock deductions."""
    clean_reason = reason.strip()
    if not clean_reason:
        raise ValidationError("A reason is required to void a bill.")

    sale = db.session.get(Sale, sale_id)
    if sale is None:
        raise NotFoundError("Bill not found.")
    if sale.status == "void":
        raise ConflictError("This bill has already been voided.")

    sale.status = "void"
    sale.void_reason = clean_reason
    sale.voided_at = utcnow()
    sale.voided_by = user_id

    try:
        reverse_sale_stock(sale, user_id)
        db.session.commit()
    except Exception:
        db.session.rollback()
        BILLING_ERRORS_TOTAL.inc()
        raise

    BILLS_VOIDED_TOTAL.inc()
    return sale


def create_exchange(
    payload: dict, original_sale_id: int, user_id: int
) -> tuple[SaleExchange, Sale, list[dict]]:
    """
    Process a partial return against a saved bill and create a replacement bill.

    The original bill remains saved. Selected items are credited (and their stock
    restored); a new saved bill holds the replacement items. Payments on the new
    bill cover only ``new total - return credit``. Refunds are not supported, so
    the returned value may not exceed the replacement value.

    Returns (exchange, new_sale, warnings).
    """
    original = db.session.get(Sale, original_sale_id)
    if original is None:
        raise NotFoundError("Original bill not found.")
    if original.status != "saved":
        raise ConflictError("Only a saved bill can be exchanged.")

    returns_in = payload.get("return_items") or []
    if not returns_in:
        raise ValidationError("Select at least one item to return.")

    # Quantities already credited by earlier exchanges of this bill.
    returned_qty_map: dict[int, Decimal] = defaultdict(lambda: Decimal("0"))
    prior_returned = db.session.scalars(
        db.select(SaleExchangeItem)
        .join(SaleExchange)
        .where(SaleExchange.original_sale_id == original.id)
    ).all()
    for prior in prior_returned:
        returned_qty_map[prior.sale_item_id] += Decimal(str(prior.quantity))

    items_by_id = {line.id: line for line in original.items}
    returned_lines: list[tuple[SaleItem, Decimal, int]] = []
    return_credit_paise = 0
    seen_item_ids: set[int] = set()

    for returned in returns_in:
        sale_item_id = int(returned["sale_item_id"])
        if sale_item_id in seen_item_ids:
            raise ValidationError("List each returned item only once.")
        seen_item_ids.add(sale_item_id)

        line = items_by_id.get(sale_item_id)
        if line is None:
            raise ValidationError("A selected return item does not belong to this bill.")

        requested_qty = Decimal(str(returned.get("quantity", "1")))
        if requested_qty <= 0:
            raise ValidationError("Return quantity must be greater than zero.")

        billed_qty = Decimal(str(line.quantity))
        already_returned = returned_qty_map.get(sale_item_id, Decimal("0"))
        remaining_qty = quantize_qty_for_exchange(billed_qty - already_returned)
        if requested_qty > remaining_qty:
            raise ValidationError(
                f"Cannot return more than {remaining_qty} {line.unit} of "
                f"{line.material_name} on this bill."
            )

        credit = round_paise(Decimal(line.amount_paise) * requested_qty / billed_qty)
        credit = min(credit, line.amount_paise)
        returned_lines.append((line, quantize_qty_for_exchange(requested_qty), credit))
        return_credit_paise += credit

    new_items, deduction_requests, subtotal_paise = _build_sale_items(
        payload.get("items") or []
    )

    settings = db.session.get(ShopSettings, 1)
    if settings is None:
        settings = ShopSettings(id=1)
        db.session.add(settings)
        db.session.flush()

    discount_type = payload.get("discount_type") or "none"
    discount_value = Decimal(str(payload.get("discount_value", "0")))
    gst_enabled = (
        bool(payload["gst_enabled"])
        if payload.get("gst_enabled") is not None
        else bool(settings.gst_enabled)
    )
    gst_rate_bps = (
        int(payload["gst_rate_bps"])
        if payload.get("gst_rate_bps") is not None
        else int(settings.default_gst_rate_bps)
    )
    gst_inclusive = (
        bool(payload["gst_inclusive"])
        if payload.get("gst_inclusive") is not None
        else bool(settings.gst_inclusive)
    )

    totals = compute_bill_totals(
        subtotal_paise=subtotal_paise,
        discount_type=discount_type,
        discount_value=discount_value,
        gst_enabled=gst_enabled,
        gst_rate_bps=gst_rate_bps,
        gst_inclusive=gst_inclusive,
    )
    new_total_paise = totals.total_paise
    net_payable_paise = new_total_paise - return_credit_paise
    if net_payable_paise < 0:
        raise ValidationError(
            "Refunds are not supported: the returned value is greater than the "
            "replacement items value."
        )

    allowed_modes = {"cash", "upi", "card", "credit"}
    normalized_payments: list[tuple[str, int]] = []
    payments_sum = 0
    cash_sum = 0
    for payment in payload.get("payments") or []:
        mode = str(payment.get("mode") or "").strip().lower()
        amount = int(payment.get("amount_paise") or 0)
        if mode not in allowed_modes:
            raise ValidationError("Payment mode must be cash, upi, card, or credit.")
        if amount <= 0:
            raise ValidationError("Each payment amount must be greater than zero.")
        payments_sum += amount
        if mode == "cash":
            cash_sum += amount
        normalized_payments.append((mode, amount))

    if net_payable_paise > 0:
        if payments_sum == 0:
            raise ValidationError(
                "Payment amounts are required when an amount is payable after exchange credit."
            )
        if payments_sum > net_payable_paise:
            raise ValidationError(
                "Payment amounts cannot exceed the amount payable after exchange credit."
            )

    cash_received_paise = payload.get("cash_received_paise")
    change_paise = 0
    if cash_sum > 0:
        if cash_received_paise is None:
            raise ValidationError("Cash received amount is required when cash is used.")
        cash_received_paise = int(cash_received_paise)
        if cash_received_paise < cash_sum:
            raise ValidationError("Cash received cannot be less than cash portion.")
        change_paise = cash_received_paise - cash_sum
    else:
        cash_received_paise = None
        change_paise = 0

    new_sale = Sale(
        bill_no=_next_bill_no(),
        idempotency_key=None,
        customer_id=original.customer_id,
        customer_name_snapshot=original.customer_name_snapshot,
        customer_phone_snapshot=original.customer_phone_snapshot,
        subtotal_paise=totals.subtotal_paise,
        discount_type=discount_type,
        discount_value=discount_value,
        discount_paise=totals.discount_paise,
        taxable_paise=totals.taxable_paise,
        gst_enabled=gst_enabled,
        gst_rate_bps=gst_rate_bps if gst_enabled else 0,
        gst_inclusive=gst_inclusive,
        gst_paise=totals.gst_paise,
        total_paise=new_total_paise,
        exchange_credit_paise=return_credit_paise,
        cash_received_paise=cash_received_paise,
        change_paise=change_paise,
        status="saved",
        created_by=user_id,
        items=new_items,
    )
    db.session.add(new_sale)
    db.session.flush()

    for mode, amount in normalized_payments:
        db.session.add(
            SalePayment(sale_id=new_sale.id, payment_mode=mode, amount_paise=amount)
        )

    exchange = SaleExchange(
        exchange_no=_next_exchange_no(),
        original_sale_id=original.id,
        new_sale_id=new_sale.id,
        reason=(payload.get("reason") or "").strip() or None,
        return_credit_paise=return_credit_paise,
        new_total_paise=new_total_paise,
        net_payable_paise=net_payable_paise,
        created_by=user_id,
        items=[
            SaleExchangeItem(
                sale_item_id=line.id,
                category_id=line.category_id,
                material_id=line.material_id,
                category_name=line.category_name,
                material_name=line.material_name,
                option_names=line.option_names,
                quantity=quantity,
                unit=line.unit,
                credit_paise=credit,
            )
            for line, quantity, credit in returned_lines
        ],
    )
    db.session.add(exchange)

    try:
        restore_returned_stock(
            original,
            [(line, quantity) for line, quantity, _credit in returned_lines],
            user_id,
            f"Exchange {exchange.exchange_no}",
            Decimal(str(settings.default_low_stock_threshold)),
        )
        warnings = deduct_for_sale(new_sale, deduction_requests, settings, user_id)
        db.session.commit()
    except Exception:
        db.session.rollback()
        BILLING_ERRORS_TOTAL.inc()
        raise

    EXCHANGES_CREATED_TOTAL.inc()
    REVENUE_PAISE_TOTAL.inc(net_payable_paise)
    for _category, material, _qty, _unit in deduction_requests:
        STOCK_DEDUCTIONS_TOTAL.labels(material=material.name).inc()

    return exchange, new_sale, warnings


def quantize_qty_for_exchange(value: Decimal) -> Decimal:
    """Round a return quantity to two decimals, half-up (mirrors stock quantities)."""
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
