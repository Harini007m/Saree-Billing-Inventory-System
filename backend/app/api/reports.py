from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, jsonify, request

from app.services.auth import require_role
from app.services.reports import (
    get_daily_report,
    get_exchanges_report,
    get_inventory_report,
    get_monthly_report,
)

IST = ZoneInfo("Asia/Kolkata")

reports_bp = Blueprint("reports", __name__, url_prefix="/api/v1/reports")


@reports_bp.get("/daily")
@require_role("owner")
def daily_report():
    return jsonify(get_daily_report(request.args.get("date")))


@reports_bp.get("/monthly")
@require_role("owner")
def monthly_report():
    return jsonify(get_monthly_report(request.args.get("month")))


@reports_bp.get("/inventory")
@require_role("owner")
def inventory_report():
    return jsonify(get_inventory_report())


@reports_bp.get("/exchanges")
@require_role("owner")
def exchanges_report():
    return jsonify(
        get_exchanges_report(request.args.get("from"), request.args.get("to"))
    )


@reports_bp.get("/day-close")
@require_role("owner")
def day_close_report():
    from sqlalchemy.orm import selectinload
    from app.models import Sale, SaleExchange
    from app.extensions import db
    from app.services.errors import ValidationError

    date_s = request.args.get("date")
    if date_s:
        try:
            target = date.fromisoformat(date_s)
        except ValueError as exc:
            raise ValidationError("Invalid date. Use YYYY-MM-DD.") from exc
    else:
        target = datetime.now(IST).date()
    start_utc = datetime.combine(target, time.min, tzinfo=IST).astimezone(timezone.utc)
    end_utc = datetime.combine(target, time.max, tzinfo=IST).astimezone(timezone.utc)
    sales = db.session.scalars(
        db.select(Sale)
        .options(selectinload(Sale.payments))
        .where(Sale.created_at >= start_utc, Sale.created_at <= end_utc)
    ).all()
    saved = [s for s in sales if s.status == "saved"]
    voided = [s for s in sales if s.status == "void"]
    cash_paise = 0
    upi_paise = 0
    card_paise = 0
    credit_paise = 0
    for s in saved:
        for p in s.payments:
            if p.payment_mode == "cash":
                cash_paise += p.amount_paise
            elif p.payment_mode == "upi":
                upi_paise += p.amount_paise
            elif p.payment_mode == "card":
                card_paise += p.amount_paise
            elif p.payment_mode == "credit":
                credit_paise += p.amount_paise
    by_mode_list = [
        {"mode": "cash", "amount_paise": cash_paise},
        {"mode": "upi", "amount_paise": upi_paise},
        {"mode": "card", "amount_paise": card_paise},
        {"mode": "credit", "amount_paise": credit_paise},
    ]
    exchanges = db.session.scalars(
        db.select(SaleExchange).where(
            SaleExchange.created_at >= start_utc,
            SaleExchange.created_at <= end_utc,
        )
    ).all()
    return jsonify({
        "date": target.isoformat(),
        "bill_count": len(saved),
        "void_count": len(voided),
        "voided_amount_paise": sum(s.total_paise for s in voided),
        "exchange_count": len(exchanges),
        "return_credit_paise": sum(e.return_credit_paise for e in exchanges),
        "totals": {
            "total_sales_paise": sum(s.total_paise for s in saved),
            "cash_expected_paise": cash_paise,
            "by_mode": by_mode_list,
            "exchange_count": len(exchanges),
            "return_credit_paise": sum(e.return_credit_paise for e in exchanges),
        },
    })
