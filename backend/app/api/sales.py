from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, g, jsonify, request
from sqlalchemy import or_
from sqlalchemy.orm import selectinload

from app.api.serializers import serialize_exchange, serialize_sale, serialize_shop_settings
from app.extensions import db
from app.models import Sale, SaleExchange, ShopSettings
from app.schemas import CreateExchangeInput, CreateSaleInput, VoidSaleInput, parse_json
from app.services.auth import require_auth, require_role
from app.services.billing import create_exchange, create_sale, void_sale
from app.services.errors import NotFoundError, ValidationError

sales_bp = Blueprint("sales", __name__, url_prefix="/api/v1/sales")
IST = ZoneInfo("Asia/Kolkata")


@sales_bp.post("")
@require_auth
def create_bill():
    body = parse_json(CreateSaleInput, request.get_json(silent=True))
    sale, warnings, deduplicated = create_sale(body.model_dump(), g.current_user.id)
    settings = db.session.get(ShopSettings, 1)
    status_code = 200 if deduplicated else 201
    return (
        jsonify(
            {
                "sale": serialize_sale(sale),
                "warnings": warnings,
                "deduplicated": deduplicated,
                "shop": serialize_shop_settings(settings) if settings else None,
            }
        ),
        status_code,
    )


@sales_bp.get("")
@require_auth
def list_bills():
    from_s = request.args.get("from")
    to_s = request.args.get("to")
    q = (request.args.get("q") or "").strip()
    status = request.args.get("status")

    stmt = db.select(Sale).options(selectinload(Sale.items))

    if from_s:
        try:
            d_from = date.fromisoformat(from_s)
        except ValueError as exc:
            raise ValidationError("Invalid 'from' date. Use YYYY-MM-DD.") from exc
        start_utc = datetime.combine(d_from, time.min, tzinfo=IST).astimezone(timezone.utc)
        stmt = stmt.where(Sale.created_at >= start_utc)

    if to_s:
        try:
            d_to = date.fromisoformat(to_s)
        except ValueError as exc:
            raise ValidationError("Invalid 'to' date. Use YYYY-MM-DD.") from exc
        end_utc = (
            datetime.combine(d_to, time.min, tzinfo=IST) + timedelta(days=1)
        ).astimezone(timezone.utc)
        stmt = stmt.where(Sale.created_at < end_utc)

    if status in ("saved", "void"):
        stmt = stmt.where(Sale.status == status)

    if q:
        pattern = f"%{q}%"
        stmt = stmt.where(
            or_(
                Sale.bill_no.ilike(pattern),
                Sale.customer_name_snapshot.ilike(pattern),
                Sale.customer_phone_snapshot.ilike(pattern),
            )
        )

    stmt = stmt.order_by(Sale.created_at.desc(), Sale.id.desc()).limit(200)
    rows = db.session.scalars(stmt).all()
    return jsonify({"sales": [serialize_sale(s, include_items=False) for s in rows]})


@sales_bp.get("/<int:sale_id>")
@require_auth
def get_bill(sale_id: int):
    sale = db.session.scalar(
        db.select(Sale).options(selectinload(Sale.items)).where(Sale.id == sale_id)
    )
    if not sale:
        raise NotFoundError("Bill not found.")
    settings = db.session.get(ShopSettings, 1)
    return jsonify(
        {
            "sale": serialize_sale(sale),
            "shop": serialize_shop_settings(settings) if settings else None,
        }
    )


@sales_bp.post("/<int:sale_id>/void")
@require_role("owner")
def void_bill(sale_id: int):
    body = parse_json(VoidSaleInput, request.get_json(silent=True))
    sale = void_sale(sale_id, body.reason, g.current_user.id)
    return jsonify({"sale": serialize_sale(sale)})


@sales_bp.post("/<int:sale_id>/exchange")
@require_role("owner")
def exchange_bill(sale_id: int):
    """Return selected items from a saved bill and create a replacement bill."""
    body = parse_json(CreateExchangeInput, request.get_json(silent=True))
    exchange, new_sale, warnings = create_exchange(
        body.model_dump(), sale_id, g.current_user.id
    )
    original = db.session.get(Sale, sale_id)
    return (
        jsonify(
            {
                "exchange": serialize_exchange(exchange),
                "original_sale": serialize_sale(original),
                "new_sale": serialize_sale(new_sale),
                "warnings": warnings,
            }
        ),
        201,
    )


@sales_bp.get("/<int:sale_id>/exchanges")
@require_auth
def list_bill_exchanges(sale_id: int):
    """List return/exchange records linked to an original bill."""
    rows = db.session.scalars(
        db.select(SaleExchange)
        .options(selectinload(SaleExchange.items))
        .where(
            or_(
                SaleExchange.original_sale_id == sale_id,
                SaleExchange.new_sale_id == sale_id,
            )
        )
        .order_by(SaleExchange.created_at.asc(), SaleExchange.id.asc())
    ).all()
    return jsonify({"exchanges": [serialize_exchange(e) for e in rows]})
