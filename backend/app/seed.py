from decimal import Decimal
from flask import current_app

from app.extensions import db
from app.models import Category, Inventory, ItemOption, Material, ShopSettings, User
from app.services.auth import hash_password


DEFAULT_CATEGORIES = [
    {"name": "Saree", "kind": "saree", "default_unit": "piece", "sort_order": 1},
    {"name": "Fabric", "kind": "fabric", "default_unit": "metre", "sort_order": 2},
    {"name": "Other", "kind": "other", "default_unit": "piece", "sort_order": 3},
]

DEFAULT_MATERIALS = {
    "Saree": [
        ("Cotton", 85000, 0, True, Decimal("25.00")),
        ("Semi-cotton", 110000, 0, True, Decimal("20.00")),
        ("Silk", 450000, 0, True, Decimal("12.00")),
        ("Soft silk", 280000, 0, True, Decimal("18.00")),
        ("Jute", 150000, 0, True, Decimal("15.00")),
        ("Polyester", 65000, 0, True, Decimal("30.00")),
    ],
    "Fabric": [
        ("Cotton", 0, 12000, True, Decimal("40.00")),
        ("Semi-cotton", 0, 15000, True, Decimal("30.00")),
        ("Silk", 0, 45000, True, Decimal("20.00")),
        ("Soft silk", 0, 32000, True, Decimal("25.00")),
        ("Jute", 0, 18000, True, Decimal("15.00")),
        ("Polyester", 0, 9000, True, Decimal("50.00")),
    ],
    "Other": [
        ("Blouse bit", 15000, 0, True, Decimal("40.00")),
        ("Petticoat", 25000, 0, True, Decimal("25.00")),
        ("Fall & Pico", 6000, 0, False, Decimal("0.00")),
    ],
}

DEFAULT_OPTIONS = {
    "Saree": ["Regular wear", "Party wear", "Festive wear", "Bridal"],
    "Fabric": ["Blouse piece", "Unstitched suit", "Lining"],
    "Other": ["Standard", "Custom"],
}


def seed_database() -> None:
    """Idempotently populate default shop settings, users, catalog, and initial inventory."""
    if db.session.get(ShopSettings, 1) is None:
        db.session.add(
            ShopSettings(
                id=1,
                shop_name="VEERAS Sarees",
                address="Nehru Street, Alangombu, Sirumugai, Tamil Nadu 641302",
                phone="",
                gstin="",
                gst_enabled=True,
                default_gst_rate_bps=500,
                gst_inclusive=False,
                allow_negative_stock=False,
                default_low_stock_threshold=Decimal("5.00"),
                invoice_footer="Thank you for shopping with VEERAS Sarees!",
            )
        )

    owner_username = current_app.config.get("DEFAULT_ADMIN_USERNAME", "owner")
    owner_password = current_app.config.get("DEFAULT_ADMIN_PASSWORD", "owner123")
    if db.session.scalar(db.select(User).where(User.username == owner_username)) is None:
        db.session.add(
            User(
                name="Shop Owner",
                username=owner_username,
                password_hash=hash_password(owner_password),
                role="owner",
                active=True,
            )
        )

    staff_username = current_app.config.get("DEFAULT_STAFF_USERNAME", "staff")
    staff_password = current_app.config.get("DEFAULT_STAFF_PASSWORD", "staff123")
    if db.session.scalar(db.select(User).where(User.username == staff_username)) is None:
        db.session.add(
            User(
                name="Billing Staff",
                username=staff_username,
                password_hash=hash_password(staff_password),
                role="staff",
                active=True,
            )
        )

    db.session.flush()

    categories_by_name: dict[str, Category] = {}
    for cat_data in DEFAULT_CATEGORIES:
        cat = db.session.scalar(
            db.select(Category).where(Category.name == cat_data["name"])
        )
        if cat is None:
            cat = Category(**cat_data, active=True)
            db.session.add(cat)
            db.session.flush()
        categories_by_name[cat.name] = cat

    for cat_name, materials in DEFAULT_MATERIALS.items():
        cat = categories_by_name[cat_name]
        inv_unit = "metre" if cat.kind == "fabric" else "piece"
        for mat_name, price_paise, rate_paise, track_stock, initial_qty in materials:
            mat = db.session.scalar(
                db.select(Material).where(
                    Material.category_id == cat.id, Material.name == mat_name
                )
            )
            if mat is None:
                mat = Material(
                    category_id=cat.id,
                    name=mat_name,
                    default_price_paise=price_paise,
                    default_rate_per_metre_paise=rate_paise,
                    track_stock=track_stock,
                    active=True,
                )
                db.session.add(mat)
                db.session.flush()

            if track_stock:
                inv = db.session.scalar(
                    db.select(Inventory).where(
                        Inventory.category_id == cat.id, Inventory.material_id == mat.id
                    )
                )
                if inv is None:
                    db.session.add(
                        Inventory(
                            category_id=cat.id,
                            material_id=mat.id,
                            quantity=initial_qty,
                            unit=inv_unit,
                            low_stock_threshold=Decimal("5.00"),
                        )
                    )

    for cat_name, opt_names in DEFAULT_OPTIONS.items():
        cat = categories_by_name[cat_name]
        for opt_name in opt_names:
            opt = db.session.scalar(
                db.select(ItemOption).where(
                    ItemOption.category_id == cat.id, ItemOption.name == opt_name
                )
            )
            if opt is None:
                db.session.add(
                    ItemOption(category_id=cat.id, name=opt_name, active=True)
                )

    db.session.commit()
