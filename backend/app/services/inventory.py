from decimal import Decimal, ROUND_HALF_UP

from app.extensions import db
from app.models import Category, Inventory, Material, Sale, SaleItem, ShopSettings, StockMovement
from app.services.errors import InsufficientStockError, NotFoundError, ValidationError


def quantize_qty(val: Decimal) -> Decimal:
    """Round quantities to 2 decimal places."""
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def to_inventory_delta(sale_qty: Decimal, sale_unit: str, inv_unit: str) -> Decimal:
    """Convert a sale line quantity into the inventory unit (e.g. cm -> metre)."""
    if sale_unit == inv_unit:
        return quantize_qty(sale_qty)
    if inv_unit == "metre" and sale_unit == "cm":
        return quantize_qty(sale_qty / Decimal("100"))
    if inv_unit == "cm" and sale_unit == "metre":
        return quantize_qty(sale_qty * Decimal("100"))
    return quantize_qty(sale_qty)


def default_inventory_unit(category: Category) -> str:
    """Map category default unit to canonical inventory unit (piece or metre)."""
    if category.kind == "fabric" or category.default_unit in ("metre", "cm"):
        return "metre"
    return "piece"


def get_or_create_inventory(
    category: Category,
    material: Material,
    default_threshold: Decimal,
    lock: bool = False,
) -> Inventory:
    """Fetch existing inventory row (optionally locked) or initialize one at zero."""
    stmt = db.select(Inventory).where(
        Inventory.category_id == category.id,
        Inventory.material_id == material.id,
    )
    if lock and db.session.bind and db.session.bind.dialect.name != "sqlite":
        stmt = stmt.with_for_update()

    inv = db.session.scalar(stmt)
    if inv is None:
        inv = Inventory(
            category_id=category.id,
            material_id=material.id,
            quantity=Decimal("0.00"),
            unit=default_inventory_unit(category),
            low_stock_threshold=quantize_qty(default_threshold),
        )
        db.session.add(inv)
        db.session.flush()
    return inv


def deduct_for_sale(
    sale: Sale,
    deduction_requests: list[tuple[Category, Material, Decimal, str]],
    settings: ShopSettings,
    user_id: int,
) -> list[dict]:
    """
    Atomically deduct stock for billed items in deterministic order to avoid deadlocks.

    Returns a list of warning dicts for low or negative stock.
    """
    warnings: list[dict] = []
    if not deduction_requests:
        return warnings

    # Aggregate deductions per (category_id, material_id) and sort for deadlock-free locking
    grouped: dict[tuple[int, int], tuple[Category, Material, Decimal]] = {}
    for category, material, sale_qty, sale_unit in deduction_requests:
        inv_unit = default_inventory_unit(category)
        delta_qty = to_inventory_delta(sale_qty, sale_unit, inv_unit)
        key = (category.id, material.id)
        if key in grouped:
            prev_cat, prev_mat, prev_qty = grouped[key]
            grouped[key] = (prev_cat, prev_mat, prev_qty + delta_qty)
        else:
            grouped[key] = (category, material, delta_qty)

    insufficient_items: list[dict] = []
    default_thresh = Decimal(str(settings.default_low_stock_threshold))

    for key in sorted(grouped.keys()):
        category, material, req_qty = grouped[key]
        inv = get_or_create_inventory(category, material, default_thresh, lock=True)
        current_qty = Decimal(str(inv.quantity))
        new_qty = quantize_qty(current_qty - req_qty)

        if new_qty < Decimal("0.00"):
            if not settings.allow_negative_stock:
                insufficient_items.append(
                    {
                        "category": category.name,
                        "material": material.name,
                        "available": float(current_qty),
                        "requested": float(req_qty),
                        "unit": inv.unit,
                    }
                )
                continue
            warnings.append(
                {
                    "type": "negative_stock",
                    "category": category.name,
                    "material": material.name,
                    "balance": float(new_qty),
                    "unit": inv.unit,
                    "message": (
                        f"{category.name} - {material.name} stock is now {new_qty} {inv.unit} "
                        "(below zero, approximate)."
                    ),
                }
            )
        elif new_qty <= Decimal(str(inv.low_stock_threshold)):
            warnings.append(
                {
                    "type": "low_stock",
                    "category": category.name,
                    "material": material.name,
                    "balance": float(new_qty),
                    "threshold": float(inv.low_stock_threshold),
                    "unit": inv.unit,
                    "message": (
                        f"Low stock: {category.name} - {material.name} has {new_qty} {inv.unit} left."
                    ),
                }
            )

        inv.quantity = new_qty
        db.session.add(
            StockMovement(
                inventory_id=inv.id,
                delta=quantize_qty(-req_qty),
                balance_after=new_qty,
                reason="sale",
                sale_id=sale.id,
                note=f"Bill {sale.bill_no}",
                created_by=user_id,
            )
        )

    if insufficient_items:
        raise InsufficientStockError(
            "Insufficient stock for one or more items.",
            details={"items": insufficient_items},
        )

    return warnings


def reverse_sale_stock(sale: Sale, user_id: int) -> None:
    """Reverse all stock movements generated by a sale when it is voided."""
    movements = db.session.scalars(
        db.select(StockMovement)
        .where(StockMovement.sale_id == sale.id, StockMovement.reason == "sale")
        .order_by(StockMovement.inventory_id.asc())
    ).all()

    for m in movements:
        stmt = db.select(Inventory).where(Inventory.id == m.inventory_id)
        if db.session.bind and db.session.bind.dialect.name != "sqlite":
            stmt = stmt.with_for_update()
        inv = db.session.scalar(stmt)
        if inv is None:
            continue
        reversal_delta = quantize_qty(-Decimal(str(m.delta)))
        new_qty = quantize_qty(Decimal(str(inv.quantity)) + reversal_delta)
        inv.quantity = new_qty
        db.session.add(
            StockMovement(
                inventory_id=inv.id,
                delta=reversal_delta,
                balance_after=new_qty,
                reason="void",
                sale_id=sale.id,
                note=f"Voided {sale.bill_no}: {sale.void_reason or ''}".strip(),
                created_by=user_id,
            )
        )


def restore_returned_stock(
    sale: Sale,
    returns: list[tuple[SaleItem, Decimal]],
    user_id: int,
    reference: str,
    default_threshold: Decimal,
) -> None:
    """Add returned items back to stock with an audit movement per material."""
    grouped: dict[tuple[int, int], tuple[Category, Material, Decimal]] = {}
    for item, return_qty in returns:
        if not item.deduct_stock:
            continue
        category = db.session.get(Category, item.category_id) if item.category_id else None
        material = db.session.get(Material, item.material_id) if item.material_id else None
        if not category or not material:
            raise ValidationError(
                f"Cannot restock '{item.category_name} - {item.material_name}': "
                "its catalog entry is no longer available."
            )
        inv_unit = default_inventory_unit(category)
        delta_qty = to_inventory_delta(return_qty, item.unit, inv_unit)
        key = (category.id, material.id)
        if key in grouped:
            prev_cat, prev_mat, prev_qty = grouped[key]
            grouped[key] = (prev_cat, prev_mat, prev_qty + delta_qty)
        else:
            grouped[key] = (category, material, delta_qty)

    for key in sorted(grouped.keys()):
        category, material, delta_qty = grouped[key]
        inv = get_or_create_inventory(category, material, default_threshold, lock=True)
        new_qty = quantize_qty(Decimal(str(inv.quantity)) + delta_qty)
        inv.quantity = new_qty
        db.session.add(
            StockMovement(
                inventory_id=inv.id,
                delta=quantize_qty(delta_qty),
                balance_after=new_qty,
                reason="return",
                sale_id=sale.id,
                note=f"{reference} - returned from {sale.bill_no}"[:255],
                created_by=user_id,
            )
        )


def adjust_stock(
    category_id: int,
    material_id: int,
    mode: str,
    quantity: Decimal,
    note: str,
    user_id: int,
    low_stock_threshold: Decimal | None = None,
) -> Inventory:
    """Manually restock ('add') or set exact count ('correct') with an audit movement row."""
    category = db.session.get(Category, category_id)
    material = db.session.get(Material, material_id)
    if not category or not material or material.category_id != category.id:
        raise NotFoundError("Category/material combination not found.")

    clean_note = note.strip()
    if not clean_note:
        raise ValidationError("A note is required for stock adjustments.")

    settings = db.session.get(ShopSettings, 1)
    default_thresh = (
        Decimal(str(settings.default_low_stock_threshold)) if settings else Decimal("5.00")
    )
    inv = get_or_create_inventory(category, material, default_thresh, lock=True)

    if low_stock_threshold is not None:
        if low_stock_threshold < Decimal("0"):
            raise ValidationError("Low stock threshold cannot be negative.")
        inv.low_stock_threshold = quantize_qty(low_stock_threshold)

    current_qty = Decimal(str(inv.quantity))
    qty = quantize_qty(quantity)

    if mode == "add":
        if qty <= Decimal("0"):
            raise ValidationError("Restock quantity must be greater than zero.")
        delta = qty
        new_qty = quantize_qty(current_qty + qty)
        reason = "restock"
    elif mode == "correct":
        if qty < Decimal("0"):
            raise ValidationError("Corrected stock count cannot be negative.")
        delta = quantize_qty(qty - current_qty)
        new_qty = qty
        reason = "correction"
    else:
        raise ValidationError("Invalid adjustment mode. Use 'add' or 'correct'.")

    inv.quantity = new_qty
    db.session.add(
        StockMovement(
            inventory_id=inv.id,
            delta=delta,
            balance_after=new_qty,
            reason=reason,
            sale_id=None,
            note=clean_note,
            created_by=user_id,
        )
    )
    db.session.commit()
    return inv
