from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import func
from sqlalchemy.orm import selectinload

from app.extensions import db
from app.models import Inventory, Sale, SaleExchange, SaleExchangeItem
from app.services.errors import ValidationError

IST = ZoneInfo("Asia/Kolkata")


def _period_bounds_utc(start_local: datetime, end_local: datetime) -> tuple[datetime, datetime]:
    """Convert Asia/Kolkata local boundaries to UTC for querying indexed timestamps."""
    return start_local.astimezone(timezone.utc), end_local.astimezone(timezone.utc)


def _aggregate_sales(sales: list[Sale]) -> dict:
    """Compute revenue, discount, GST, and category/material breakdowns for saved sales."""
    bill_count = len(sales)
    subtotal_paise = sum(s.subtotal_paise for s in sales)
    total_revenue_paise = sum(s.total_paise for s in sales)
    total_discount_paise = sum(s.discount_paise for s in sales)
    discounted_bills = sum(1 for s in sales if s.discount_paise > 0)
    total_gst_paise = sum(s.gst_paise for s in sales)
    taxable_paise = sum(s.taxable_paise for s in sales)
    gst_bills = sum(1 for s in sales if s.gst_enabled and s.gst_paise > 0)
    average_bill_paise = round(total_revenue_paise / bill_count) if bill_count else 0

    cat_map: dict[str, dict] = defaultdict(
        lambda: {"category_name": "", "item_count": 0, "amount_paise": 0}
    )
    mat_map: dict[tuple[str, str], dict] = defaultdict(
        lambda: {
            "category_name": "",
            "material_name": "",
            "item_count": 0,
            "quantity": Decimal("0.00"),
            "amount_paise": 0,
        }
    )

    for sale in sales:
        for item in sale.items:
            c = cat_map[item.category_name]
            c["category_name"] = item.category_name
            c["item_count"] += 1
            c["amount_paise"] += item.amount_paise

            m_key = (item.category_name, item.material_name)
            m = mat_map[m_key]
            m["category_name"] = item.category_name
            m["material_name"] = item.material_name
            m["item_count"] += 1
            m["quantity"] += Decimal(str(item.quantity))
            m["amount_paise"] += item.amount_paise

    by_category = sorted(cat_map.values(), key=lambda x: x["amount_paise"], reverse=True)
    by_material = sorted(
        [
            {**v, "quantity": float(v["quantity"])}
            for v in mat_map.values()
        ],
        key=lambda x: x["amount_paise"],
        reverse=True,
    )

    return {
        "bill_count": bill_count,
        "average_bill_paise": average_bill_paise,
        "subtotal_paise": subtotal_paise,
        "total_revenue_paise": total_revenue_paise,
        "discount_summary": {
            "total_discount_paise": total_discount_paise,
            "discounted_bill_count": discounted_bills,
        },
        "gst_summary": {
            "taxable_paise": taxable_paise,
            "total_gst_paise": total_gst_paise,
            "gst_bill_count": gst_bills,
        },
        "by_category": by_category,
        "by_material": by_material,
    }


def serialize_exchange(exchange: SaleExchange) -> dict:
    """Lightweight exchange view for reports (avoids an API-layer import)."""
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
        "items": [
            {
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
            for item in exchange.items
        ],
    }


def _returns_summary(start_utc: datetime, end_utc: datetime) -> dict:
    """Aggregate partial returns/exchanges created in a UTC time window."""
    exchanges = db.session.scalars(
        db.select(SaleExchange)
        .options(selectinload(SaleExchange.items))
        .where(
            SaleExchange.created_at >= start_utc,
            SaleExchange.created_at < end_utc,
        )
    ).all()
    exchange_ids = [e.id for e in exchanges]
    returned_item_count = (
        int(
            db.session.scalar(
                db.select(func.count()).where(
                    SaleExchangeItem.exchange_id.in_(exchange_ids)
                )
            )
            or 0
        )
        if exchange_ids
        else 0
    )
    return {
        "exchange_count": len(exchanges),
        "returned_item_count": returned_item_count,
        "return_credit_paise": sum(e.return_credit_paise for e in exchanges),
        "net_payable_paise": sum(e.net_payable_paise for e in exchanges),
    }


def get_exchanges_report(from_str: str | None, to_str: str | None) -> dict:
    """Return exchange records within an optional inclusive IST date range."""
    stmt = db.select(SaleExchange).options(selectinload(SaleExchange.items))

    if from_str:
        try:
            d_from = date.fromisoformat(from_str)
        except ValueError as exc:
            raise ValidationError("Invalid 'from' date. Use YYYY-MM-DD.") from exc
        start_local = datetime.combine(d_from, time.min, tzinfo=IST)
        stmt = stmt.where(SaleExchange.created_at >= start_local.astimezone(timezone.utc))

    if to_str:
        try:
            d_to = date.fromisoformat(to_str)
        except ValueError as exc:
            raise ValidationError("Invalid 'to' date. Use YYYY-MM-DD.") from exc
        end_local = datetime.combine(d_to, time.min, tzinfo=IST) + timedelta(days=1)
        stmt = stmt.where(SaleExchange.created_at < end_local.astimezone(timezone.utc))

    rows = db.session.scalars(stmt.order_by(SaleExchange.created_at.desc())).all()
    return {
        "exchange_count": len(rows),
        "return_credit_paise": sum(e.return_credit_paise for e in rows),
        "net_payable_paise": sum(e.net_payable_paise for e in rows),
        "exchanges": [serialize_exchange(e) for e in rows],
    }


def get_daily_report(target_date_str: str | None) -> dict:
    """Return sales, discount, GST, and breakdown totals for a single IST calendar date."""
    if target_date_str:
        try:
            target_date = date.fromisoformat(target_date_str)
        except ValueError as exc:
            raise ValidationError("Invalid date format. Use YYYY-MM-DD.") from exc
    else:
        target_date = datetime.now(IST).date()

    start_local = datetime.combine(target_date, time.min, tzinfo=IST)
    end_local = start_local + timedelta(days=1)
    start_utc, end_utc = _period_bounds_utc(start_local, end_local)

    sales = db.session.scalars(
        db.select(Sale)
        .options(selectinload(Sale.items))
        .where(
            Sale.status == "saved",
            Sale.created_at >= start_utc,
            Sale.created_at < end_utc,
        )
        .order_by(Sale.created_at.asc())
    ).all()

    summary = _aggregate_sales(sales)
    summary["date"] = target_date.isoformat()
    returns = _returns_summary(start_utc, end_utc)
    summary["returns_summary"] = returns
    summary["net_revenue_paise"] = (
        summary["total_revenue_paise"] - returns["return_credit_paise"]
    )
    return summary


def get_monthly_report(target_month_str: str | None) -> dict:
    """Return monthly aggregates plus per-day revenue/bill counts for YYYY-MM."""
    if target_month_str:
        try:
            year_s, month_s = target_month_str.split("-")
            year, month = int(year_s), int(month_s)
            start_date = date(year, month, 1)
        except (ValueError, TypeError) as exc:
            raise ValidationError("Invalid month format. Use YYYY-MM.") from exc
    else:
        today = datetime.now(IST).date()
        start_date = date(today.year, today.month, 1)

    if start_date.month == 12:
        next_month = date(start_date.year + 1, 1, 1)
    else:
        next_month = date(start_date.year, start_date.month + 1, 1)

    start_local = datetime.combine(start_date, time.min, tzinfo=IST)
    end_local = datetime.combine(next_month, time.min, tzinfo=IST)
    start_utc, end_utc = _period_bounds_utc(start_local, end_local)

    sales = db.session.scalars(
        db.select(Sale)
        .options(selectinload(Sale.items))
        .where(
            Sale.status == "saved",
            Sale.created_at >= start_utc,
            Sale.created_at < end_utc,
        )
        .order_by(Sale.created_at.asc())
    ).all()

    summary = _aggregate_sales(sales)
    summary["month"] = f"{start_date.year:04d}-{start_date.month:02d}"
    returns = _returns_summary(start_utc, end_utc)
    summary["returns_summary"] = returns
    summary["net_revenue_paise"] = (
        summary["total_revenue_paise"] - returns["return_credit_paise"]
    )

    day_map: dict[str, dict] = {}
    for sale in sales:
        created_utc = (
            sale.created_at.replace(tzinfo=timezone.utc)
            if sale.created_at.tzinfo is None
            else sale.created_at
        )
        day_str = created_utc.astimezone(IST).date().isoformat()
        if day_str not in day_map:
            day_map[day_str] = {
                "date": day_str,
                "bill_count": 0,
                "total_revenue_paise": 0,
                "total_discount_paise": 0,
                "total_gst_paise": 0,
            }
        entry = day_map[day_str]
        entry["bill_count"] += 1
        entry["total_revenue_paise"] += sale.total_paise
        entry["total_discount_paise"] += sale.discount_paise
        entry["total_gst_paise"] += sale.gst_paise

    summary["daily_breakdown"] = [day_map[k] for k in sorted(day_map.keys())]
    return summary


def get_inventory_report() -> dict:
    """Return inventory totals and low-stock / out-of-stock item lists."""
    rows = db.session.scalars(
        db.select(Inventory)
        .options(selectinload(Inventory.category), selectinload(Inventory.material))
        .order_by(Inventory.category_id, Inventory.material_id)
    ).all()

    items = []
    low_stock_items = []
    unit_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
    out_of_stock_count = 0

    for inv in rows:
        qty = Decimal(str(inv.quantity))
        threshold = Decimal(str(inv.low_stock_threshold))
        is_low = qty <= threshold
        is_out = qty <= Decimal("0.00")
        if is_out:
            out_of_stock_count += 1
        unit_totals[inv.unit] += qty

        item_dict = {
            "inventory_id": inv.id,
            "category_id": inv.category_id,
            "category_name": inv.category.name if inv.category else "",
            "material_id": inv.material_id,
            "material_name": inv.material.name if inv.material else "",
            "quantity": float(qty),
            "unit": inv.unit,
            "low_stock_threshold": float(threshold),
            "is_low_stock": is_low,
            "is_out_of_stock": is_out,
        }
        items.append(item_dict)
        if is_low:
            low_stock_items.append(item_dict)

    return {
        "total_items": len(items),
        "low_stock_count": len(low_stock_items),
        "out_of_stock_count": out_of_stock_count,
        "totals_by_unit": {u: float(v) for u, v in unit_totals.items()},
        "low_stock_items": low_stock_items,
        "items": items,
    }
