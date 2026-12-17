from app.models import (
    Category,
    Customer,
    Inventory,
    ItemOption,
    Material,
    Sale,
    SaleExchange,
    SaleExchangeItem,
    SaleItem,
    ShopSettings,
    StockMovement,
    User,
)


def serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "username": user.username,
        "role": user.role,
        "active": user.active,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


def serialize_shop_settings(s: ShopSettings) -> dict:
    return {
        "shop_name": s.shop_name,
        "address": s.address,
        "phone": s.phone,
        "gstin": s.gstin,
        "gst_enabled": s.gst_enabled,
        "default_gst_rate_bps": s.default_gst_rate_bps,
        "gst_inclusive": s.gst_inclusive,
        "allow_negative_stock": s.allow_negative_stock,
        "default_low_stock_threshold": float(s.default_low_stock_threshold),
        "invoice_footer": s.invoice_footer,
    }


def serialize_category(c: Category) -> dict:
    return {
        "id": c.id,
        "name": c.name,
        "kind": c.kind,
        "default_unit": c.default_unit,
        "sort_order": c.sort_order,
        "active": c.active,
    }


def serialize_material(m: Material) -> dict:
    return {
        "id": m.id,
        "category_id": m.category_id,
        "name": m.name,
        "default_price_paise": m.default_price_paise,
        "default_rate_per_metre_paise": m.default_rate_per_metre_paise,
        "track_stock": m.track_stock,
        "active": m.active,
    }


def serialize_option(o: ItemOption) -> dict:
    return {
        "id": o.id,
        "category_id": o.category_id,
        "name": o.name,
        "active": o.active,
    }


def serialize_customer(c: Customer) -> dict:
    return {
        "id": c.id,
        "name": c.name,
        "phone": c.phone,
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


def serialize_sale_item(i: SaleItem) -> dict:
    return {
        "id": i.id,
        "category_id": i.category_id,
        "material_id": i.material_id,
        "category_name": i.category_name,
        "material_name": i.material_name,
        "option_names": i.option_names,
        "quantity": float(i.quantity),
        "unit": i.unit,
        "rate_paise": i.rate_paise,
        "estimated_paise": i.estimated_paise,
        "amount_paise": i.amount_paise,
        "deduct_stock": i.deduct_stock,
    }


def serialize_sale(s: Sale, include_items: bool = True) -> dict:
    payments = []
    try:
        for p in s.payments:
            payments.append({"mode": p.payment_mode, "amount_paise": p.amount_paise})
    except Exception:
        payments = []
    data = {
        "id": s.id,
        "bill_no": s.bill_no,
        "idempotency_key": s.idempotency_key,
        "customer_id": s.customer_id,
        "customer_name": s.customer_name_snapshot,
        "customer_phone": s.customer_phone_snapshot,
        "subtotal_paise": s.subtotal_paise,
        "discount_type": s.discount_type,
        "discount_value": float(s.discount_value),
        "discount_paise": s.discount_paise,
        "taxable_paise": s.taxable_paise,
        "gst_enabled": s.gst_enabled,
        "gst_rate_bps": s.gst_rate_bps,
        "gst_inclusive": s.gst_inclusive,
        "gst_paise": s.gst_paise,
        "total_paise": s.total_paise,
        "exchange_credit_paise": getattr(s, "exchange_credit_paise", 0),
        "cash_received_paise": s.cash_received_paise,
        "change_paise": s.change_paise,
        "payments": payments,
        "status": s.status,
        "void_reason": s.void_reason,
        "voided_at": s.voided_at.isoformat() if s.voided_at else None,
        "created_by": s.created_by,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }
    if include_items:
        data["items"] = [serialize_sale_item(i) for i in s.items]
    return data


def serialize_exchange_item(item: SaleExchangeItem) -> dict:
    return {
        "id": item.id,
        "sale_item_id": item.sale_item_id,
        "category_id": item.category_id,
        "material_id": item.material_id,
        "category_name": item.category_name,
        "material_name": item.material_name,
        "option_names": item.option_names,
        "quantity": float(item.quantity),
        "unit": item.unit,
        "credit_paise": item.credit_paise,
    }


def serialize_exchange(exchange: SaleExchange) -> dict:
    return {
        "id": exchange.id,
        "exchange_no": exchange.exchange_no,
        "original_sale_id": exchange.original_sale_id,
        "new_sale_id": exchange.new_sale_id,
        "reason": exchange.reason,
        "return_credit_paise": exchange.return_credit_paise,
        "new_total_paise": exchange.new_total_paise,
        "net_payable_paise": exchange.net_payable_paise,
        "created_by": exchange.created_by,
        "created_at": exchange.created_at.isoformat() if exchange.created_at else None,
        "items": [serialize_exchange_item(i) for i in exchange.items],
    }


def serialize_inventory(inv: Inventory) -> dict:
    qty = float(inv.quantity)
    thresh = float(inv.low_stock_threshold)
    return {
        "id": inv.id,
        "category_id": inv.category_id,
        "category_name": inv.category.name if inv.category else "",
        "material_id": inv.material_id,
        "material_name": inv.material.name if inv.material else "",
        "quantity": qty,
        "unit": inv.unit,
        "low_stock_threshold": thresh,
        "is_low_stock": qty <= thresh,
        "updated_at": inv.updated_at.isoformat() if inv.updated_at else None,
    }


def serialize_movement(m: StockMovement) -> dict:
    return {
        "id": m.id,
        "inventory_id": m.inventory_id,
        "category_name": m.inventory.category.name if m.inventory and m.inventory.category else "",
        "material_name": m.inventory.material.name if m.inventory and m.inventory.material else "",
        "unit": m.inventory.unit if m.inventory else "",
        "delta": float(m.delta),
        "balance_after": float(m.balance_after),
        "reason": m.reason,
        "sale_id": m.sale_id,
        "note": m.note,
        "created_by": m.created_by,
        "created_at": m.created_at.isoformat() if m.created_at else None,
    }
