from flask import Blueprint, jsonify, request
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError

from app.api.serializers import serialize_customer, serialize_sale
from app.extensions import db
from app.models import Customer, Sale
from app.schemas import CustomerInput, parse_json
from app.services.auth import require_auth
from app.services.errors import ConflictError, NotFoundError

customers_bp = Blueprint("customers", __name__, url_prefix="/api/v1/customers")


@customers_bp.get("")
@require_auth
def list_customers():
    q = (request.args.get("q") or "").strip()
    phone = (request.args.get("phone") or "").strip()

    stmt = db.select(Customer)
    if phone:
        stmt = stmt.where(Customer.phone == phone)
    elif q:
        pattern = f"%{q}%"
        stmt = stmt.where(
            or_(Customer.name.ilike(pattern), Customer.phone.ilike(pattern))
        )

    rows = db.session.scalars(stmt.order_by(Customer.name.asc()).limit(100)).all()
    return jsonify({"customers": [serialize_customer(c) for c in rows]})


@customers_bp.post("")
@require_auth
def create_customer():
    body = parse_json(CustomerInput, request.get_json(silent=True))
    customer = Customer(name=body.name.strip(), phone=body.phone.strip())
    db.session.add(customer)
    try:
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        raise ConflictError("A customer with this phone number already exists.") from exc
    return jsonify({"customer": serialize_customer(customer)}), 201


@customers_bp.get("/<int:customer_id>")
@require_auth
def get_customer(customer_id: int):
    customer = db.session.get(Customer, customer_id)
    if not customer:
        raise NotFoundError("Customer not found.")
    return jsonify({"customer": serialize_customer(customer)})


@customers_bp.put("/<int:customer_id>")
@require_auth
def update_customer(customer_id: int):
    customer = db.session.get(Customer, customer_id)
    if not customer:
        raise NotFoundError("Customer not found.")
    body = parse_json(CustomerInput, request.get_json(silent=True))
    customer.name = body.name.strip()
    customer.phone = body.phone.strip()
    try:
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        raise ConflictError("A customer with this phone number already exists.") from exc
    return jsonify({"customer": serialize_customer(customer)})


@customers_bp.get("/<int:customer_id>/sales")
@require_auth
def get_customer_sales(customer_id: int):
    customer = db.session.get(Customer, customer_id)
    if not customer:
        raise NotFoundError("Customer not found.")
    sales = db.session.scalars(
        db.select(Sale)
        .where(Sale.customer_id == customer_id)
        .order_by(Sale.created_at.desc())
    ).all()
    return jsonify(
        {
            "customer": serialize_customer(customer),
            "sales": [serialize_sale(s, include_items=False) for s in sales],
        }
    )
