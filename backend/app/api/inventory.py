from flask import Blueprint, g, jsonify, request
from sqlalchemy.orm import selectinload

from app.api.serializers import serialize_inventory, serialize_movement
from app.extensions import db
from app.models import Inventory, StockMovement
from app.schemas import StockAdjustInput, parse_json
from app.services.auth import require_auth, require_role
from app.services.inventory import adjust_stock

inventory_bp = Blueprint("inventory", __name__, url_prefix="/api/v1/inventory")


@inventory_bp.get("")
@require_auth
def list_inventory():
    rows = db.session.scalars(
        db.select(Inventory)
        .options(selectinload(Inventory.category), selectinload(Inventory.material))
        .order_by(Inventory.category_id, Inventory.material_id)
    ).all()
    return jsonify({"inventory": [serialize_inventory(r) for r in rows]})


@inventory_bp.post("/adjust")
@require_role("owner")
def adjust():
    body = parse_json(StockAdjustInput, request.get_json(silent=True))
    inv = adjust_stock(
        category_id=body.category_id,
        material_id=body.material_id,
        mode=body.mode,
        quantity=body.quantity,
        note=body.note,
        user_id=g.current_user.id,
        low_stock_threshold=body.low_stock_threshold,
    )
    return jsonify({"inventory": serialize_inventory(inv)})


@inventory_bp.get("/movements")
@require_role("owner")
def list_movements():
    inventory_id = request.args.get("inventory_id", type=int)
    stmt = db.select(StockMovement).options(
        selectinload(StockMovement.inventory).selectinload(Inventory.category),
        selectinload(StockMovement.inventory).selectinload(Inventory.material),
    )
    if inventory_id:
        stmt = stmt.where(StockMovement.inventory_id == inventory_id)
    rows = db.session.scalars(
        stmt.order_by(StockMovement.created_at.desc(), StockMovement.id.desc()).limit(200)
    ).all()
    return jsonify({"movements": [serialize_movement(m) for m in rows]})
