from flask import Blueprint, g, jsonify, request
from sqlalchemy.exc import IntegrityError

from app.api.serializers import serialize_shop_settings, serialize_user
from app.extensions import db
from app.models import ShopSettings, User
from app.schemas import ShopSettingsInput, UserCreateInput, UserUpdateInput, parse_json
from app.services.auth import hash_password, require_auth, require_role
from app.services.errors import ConflictError, NotFoundError, ValidationError

settings_bp = Blueprint("settings", __name__, url_prefix="/api/v1")


@settings_bp.get("/settings/shop")
@require_auth
def get_shop_settings():
    settings = db.session.get(ShopSettings, 1)
    if not settings:
        settings = ShopSettings(id=1)
        db.session.add(settings)
        db.session.commit()
    return jsonify({"shop_settings": serialize_shop_settings(settings)})


@settings_bp.put("/settings/shop")
@require_role("owner")
def update_shop_settings():
    body = parse_json(ShopSettingsInput, request.get_json(silent=True))
    settings = db.session.get(ShopSettings, 1)
    if not settings:
        settings = ShopSettings(id=1)
        db.session.add(settings)

    settings.shop_name = body.shop_name.strip()
    settings.address = body.address.strip()
    settings.phone = body.phone.strip()
    settings.gstin = body.gstin.strip()
    settings.gst_enabled = body.gst_enabled
    settings.default_gst_rate_bps = body.default_gst_rate_bps
    settings.gst_inclusive = body.gst_inclusive
    settings.allow_negative_stock = body.allow_negative_stock
    settings.default_low_stock_threshold = body.default_low_stock_threshold
    settings.invoice_footer = body.invoice_footer.strip()
    db.session.commit()
    return jsonify({"shop_settings": serialize_shop_settings(settings)})


@settings_bp.get("/users")
@require_role("owner")
def list_users():
    rows = db.session.scalars(db.select(User).order_by(User.id.asc())).all()
    return jsonify({"users": [serialize_user(u) for u in rows]})


@settings_bp.post("/users")
@require_role("owner")
def create_user():
    body = parse_json(UserCreateInput, request.get_json(silent=True))
    user = User(
        name=body.name.strip(),
        username=body.username,
        password_hash=hash_password(body.password),
        role=body.role,
        active=body.active,
    )
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        raise ConflictError("Username already exists.") from exc
    return jsonify({"user": serialize_user(user)}), 201


@settings_bp.patch("/users/<int:user_id>")
@require_role("owner")
def update_user(user_id: int):
    user = db.session.get(User, user_id)
    if not user:
        raise NotFoundError("User not found.")
    body = parse_json(UserUpdateInput, request.get_json(silent=True))

    if user.id == g.current_user.id and body.active is False:
        raise ValidationError("You cannot deactivate your own account.")

    if body.name is not None:
        user.name = body.name.strip()
    if body.password is not None:
        user.password_hash = hash_password(body.password)
    if body.role is not None:
        user.role = body.role
    if body.active is not None:
        user.active = body.active

    db.session.commit()
    return jsonify({"user": serialize_user(user)})
