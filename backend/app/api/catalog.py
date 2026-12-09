from flask import Blueprint, jsonify, request
from sqlalchemy.exc import IntegrityError

from app.api.serializers import (
    serialize_category,
    serialize_material,
    serialize_option,
    serialize_shop_settings,
)
from app.extensions import db
from app.models import Category, ItemOption, Material, ShopSettings
from app.schemas import CategoryInput, MaterialInput, OptionInput, parse_json
from app.services.auth import require_auth, require_role
from app.services.errors import ConflictError, NotFoundError

catalog_bp = Blueprint("catalog", __name__, url_prefix="/api/v1")


def _commit_or_conflict(conflict_msg: str) -> None:
    try:
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        raise ConflictError(conflict_msg) from exc


@catalog_bp.get("/catalog")
@require_auth
def get_catalog():
    include_inactive = request.args.get("include_inactive") == "true"
    cat_q = db.select(Category).order_by(Category.sort_order, Category.id)
    mat_q = db.select(Material).order_by(Material.name)
    opt_q = db.select(ItemOption).order_by(ItemOption.name)
    if not include_inactive:
        cat_q = cat_q.where(Category.active.is_(True))
        mat_q = mat_q.where(Material.active.is_(True))
        opt_q = opt_q.where(ItemOption.active.is_(True))

    categories = db.session.scalars(cat_q).all()
    materials = db.session.scalars(mat_q).all()
    options = db.session.scalars(opt_q).all()
    settings = db.session.get(ShopSettings, 1)

    return jsonify(
        {
            "categories": [serialize_category(c) for c in categories],
            "materials": [serialize_material(m) for m in materials],
            "options": [serialize_option(o) for o in options],
            "shop_settings": serialize_shop_settings(settings) if settings else None,
        }
    )


@catalog_bp.get("/categories")
@require_auth
def list_categories():
    rows = db.session.scalars(
        db.select(Category).order_by(Category.sort_order, Category.id)
    ).all()
    return jsonify({"categories": [serialize_category(c) for c in rows]})


@catalog_bp.post("/categories")
@require_role("owner")
def create_category():
    body = parse_json(CategoryInput, request.get_json(silent=True))
    cat = Category(
        name=body.name.strip(),
        kind=body.kind,
        default_unit=body.default_unit,
        sort_order=body.sort_order,
        active=body.active,
    )
    db.session.add(cat)
    _commit_or_conflict("Category with this name already exists.")
    return jsonify({"category": serialize_category(cat)}), 201


@catalog_bp.put("/categories/<int:category_id>")
@require_role("owner")
def update_category(category_id: int):
    cat = db.session.get(Category, category_id)
    if not cat:
        raise NotFoundError("Category not found.")
    body = parse_json(CategoryInput, request.get_json(silent=True))
    cat.name = body.name.strip()
    cat.kind = body.kind
    cat.default_unit = body.default_unit
    cat.sort_order = body.sort_order
    cat.active = body.active
    _commit_or_conflict("Category with this name already exists.")
    return jsonify({"category": serialize_category(cat)})


@catalog_bp.delete("/categories/<int:category_id>")
@require_role("owner")
def delete_category(category_id: int):
    cat = db.session.get(Category, category_id)
    if not cat:
        raise NotFoundError("Category not found.")
    cat.active = False
    db.session.commit()
    return jsonify({"category": serialize_category(cat)})


@catalog_bp.get("/materials")
@require_auth
def list_materials():
    rows = db.session.scalars(
        db.select(Material).order_by(Material.category_id, Material.name)
    ).all()
    return jsonify({"materials": [serialize_material(m) for m in rows]})


@catalog_bp.post("/materials")
@require_role("owner")
def create_material():
    body = parse_json(MaterialInput, request.get_json(silent=True))
    if not db.session.get(Category, body.category_id):
        raise NotFoundError("Category not found.")
    mat = Material(
        category_id=body.category_id,
        name=body.name.strip(),
        default_price_paise=body.default_price_paise,
        default_rate_per_metre_paise=body.default_rate_per_metre_paise,
        track_stock=body.track_stock,
        active=body.active,
    )
    db.session.add(mat)
    _commit_or_conflict("Material already exists for this category.")
    return jsonify({"material": serialize_material(mat)}), 201


@catalog_bp.put("/materials/<int:material_id>")
@require_role("owner")
def update_material(material_id: int):
    mat = db.session.get(Material, material_id)
    if not mat:
        raise NotFoundError("Material not found.")
    body = parse_json(MaterialInput, request.get_json(silent=True))
    if not db.session.get(Category, body.category_id):
        raise NotFoundError("Category not found.")
    mat.category_id = body.category_id
    mat.name = body.name.strip()
    mat.default_price_paise = body.default_price_paise
    mat.default_rate_per_metre_paise = body.default_rate_per_metre_paise
    mat.track_stock = body.track_stock
    mat.active = body.active
    _commit_or_conflict("Material already exists for this category.")
    return jsonify({"material": serialize_material(mat)})


@catalog_bp.delete("/materials/<int:material_id>")
@require_role("owner")
def delete_material(material_id: int):
    mat = db.session.get(Material, material_id)
    if not mat:
        raise NotFoundError("Material not found.")
    mat.active = False
    db.session.commit()
    return jsonify({"material": serialize_material(mat)})


@catalog_bp.get("/options")
@require_auth
def list_options():
    rows = db.session.scalars(
        db.select(ItemOption).order_by(ItemOption.category_id, ItemOption.name)
    ).all()
    return jsonify({"options": [serialize_option(o) for o in rows]})


@catalog_bp.post("/options")
@require_role("owner")
def create_option():
    body = parse_json(OptionInput, request.get_json(silent=True))
    if not db.session.get(Category, body.category_id):
        raise NotFoundError("Category not found.")
    opt = ItemOption(
        category_id=body.category_id,
        name=body.name.strip(),
        active=body.active,
    )
    db.session.add(opt)
    _commit_or_conflict("Option already exists for this category.")
    return jsonify({"option": serialize_option(opt)}), 201


@catalog_bp.put("/options/<int:option_id>")
@require_role("owner")
def update_option(option_id: int):
    opt = db.session.get(ItemOption, option_id)
    if not opt:
        raise NotFoundError("Option not found.")
    body = parse_json(OptionInput, request.get_json(silent=True))
    if not db.session.get(Category, body.category_id):
        raise NotFoundError("Category not found.")
    opt.category_id = body.category_id
    opt.name = body.name.strip()
    opt.active = body.active
    _commit_or_conflict("Option already exists for this category.")
    return jsonify({"option": serialize_option(opt)})


@catalog_bp.delete("/options/<int:option_id>")
@require_role("owner")
def delete_option(option_id: int):
    opt = db.session.get(ItemOption, option_id)
    if not opt:
        raise NotFoundError("Option not found.")
    opt.active = False
    db.session.commit()
    return jsonify({"option": serialize_option(opt)})
