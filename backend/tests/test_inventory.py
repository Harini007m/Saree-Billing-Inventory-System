from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app.extensions import db
from app.models import Category, Inventory, Material


def _get_ids(app):
    with app.app_context():
        saree_cat = db.session.scalar(db.select(Category).where(Category.name == "Saree"))
        fabric_cat = db.session.scalar(db.select(Category).where(Category.name == "Fabric"))
        silk = db.session.scalar(
            db.select(Material).where(Material.category_id == saree_cat.id, Material.name == "Silk")
        )
        cotton_fab = db.session.scalar(
            db.select(Material).where(Material.category_id == fabric_cat.id, Material.name == "Cotton")
        )
        return saree_cat.id, silk.id, fabric_cat.id, cotton_fab.id


def test_atomic_deduction_cm_conversion_and_void_reversal(client, owner_headers, app):
    saree_cat_id, silk_id, fabric_cat_id, cotton_fab_id = _get_ids(app)

    # Seeded: Saree Silk = 12.00 pieces, Fabric Cotton = 40.00 metres
    resp = client.post(
        "/api/v1/sales",
        json={
            "items": [
                {"category_id": saree_cat_id, "material_id": silk_id, "quantity": 2},
                {"category_id": fabric_cat_id, "material_id": cotton_fab_id, "quantity": 150, "unit": "cm"},
            ],
            "payments": [{"mode": "cash", "amount_paise": 963900}],
            "cash_received_paise": 963900,
        },
        headers=owner_headers,
    )
    assert resp.status_code == 201, resp.get_json()
    sale_id = resp.get_json()["sale"]["id"]

    with app.app_context():
        silk_inv = db.session.scalar(
            db.select(Inventory).where(
                Inventory.category_id == saree_cat_id, Inventory.material_id == silk_id
            )
        )
        fab_inv = db.session.scalar(
            db.select(Inventory).where(
                Inventory.category_id == fabric_cat_id, Inventory.material_id == cotton_fab_id
            )
        )
        assert silk_inv.quantity == Decimal("10.00")
        assert fab_inv.quantity == Decimal("38.50")

    # Void reverses stock back to starting levels
    void_resp = client.post(
        f"/api/v1/sales/{sale_id}/void",
        json={"reason": "Customer changed mind"},
        headers=owner_headers,
    )
    assert void_resp.status_code == 200
    assert void_resp.get_json()["sale"]["status"] == "void"

    with app.app_context():
        silk_inv = db.session.scalar(
            db.select(Inventory).where(
                Inventory.category_id == saree_cat_id, Inventory.material_id == silk_id
            )
        )
        fab_inv = db.session.scalar(
            db.select(Inventory).where(
                Inventory.category_id == fabric_cat_id, Inventory.material_id == cotton_fab_id
            )
        )
        assert silk_inv.quantity == Decimal("12.00")
        assert fab_inv.quantity == Decimal("40.00")


def test_insufficient_stock_blocks_and_rolls_back_atomically(client, owner_headers, app):
    saree_cat_id, silk_id, fabric_cat_id, cotton_fab_id = _get_ids(app)

    # Request 1 cotton fabric metre (valid) + 99 silk sarees (insufficient: only 12 available)
    resp = client.post(
        "/api/v1/sales",
        json={
            "items": [
                {"category_id": fabric_cat_id, "material_id": cotton_fab_id, "quantity": 1},
                {"category_id": saree_cat_id, "material_id": silk_id, "quantity": 99},
            ],
            "payments": [{"mode": "cash", "amount_paise": 46790100}],
            "cash_received_paise": 46790100,
        },
        headers=owner_headers,
    )
    assert resp.status_code == 409
    assert resp.get_json()["error"] == "insufficient_stock"

    # Cotton fabric stock must NOT have been deducted (atomic rollback)
    with app.app_context():
        fab_inv = db.session.scalar(
            db.select(Inventory).where(
                Inventory.category_id == fabric_cat_id, Inventory.material_id == cotton_fab_id
            )
        )
        assert fab_inv.quantity == Decimal("40.00")


def test_low_stock_warning_and_manual_adjustments(client, owner_headers, app):
    saree_cat_id, silk_id, _, _ = _get_ids(app)

    # Correct stock down to 7, then sell 3 -> drops to 4 <= threshold 5 -> low_stock warning
    adj = client.post(
        "/api/v1/inventory/adjust",
        json={
            "category_id": saree_cat_id,
            "material_id": silk_id,
            "mode": "correct",
            "quantity": 7,
            "note": "Physical shelf count",
        },
        headers=owner_headers,
    )
    assert adj.status_code == 200
    assert adj.get_json()["inventory"]["quantity"] == 7.0

    sale = client.post(
        "/api/v1/sales",
        json={
            "items": [{"category_id": saree_cat_id, "material_id": silk_id, "quantity": 3}],
            "payments": [{"mode": "cash", "amount_paise": 1417500}],
            "cash_received_paise": 1417500,
        },
        headers=owner_headers,
    )
    assert sale.status_code == 201
    warnings = sale.get_json()["warnings"]
    assert any(w["type"] == "low_stock" for w in warnings)

    # Add stock back
    restock = client.post(
        "/api/v1/inventory/adjust",
        json={
            "category_id": saree_cat_id,
            "material_id": silk_id,
            "mode": "add",
            "quantity": 10,
            "note": "New weaver batch",
        },
        headers=owner_headers,
    )
    assert restock.status_code == 200
    assert restock.get_json()["inventory"]["quantity"] == 14.0

    movs = client.get("/api/v1/inventory/movements", headers=owner_headers)
    assert movs.status_code == 200
    reasons = [m["reason"] for m in movs.get_json()["movements"]]
    assert "restock" in reasons
    assert "sale" in reasons
    assert "correction" in reasons


def test_movement_date_range_filter(client, owner_headers, app):
    saree_cat_id, silk_id, _, _ = _get_ids(app)
    now = datetime.now(timezone.utc)

    restock = client.post(
        "/api/v1/inventory/adjust",
        json={
            "category_id": saree_cat_id,
            "material_id": silk_id,
            "mode": "add",
            "quantity": 2,
            "note": "Range filter check",
        },
        headers=owner_headers,
    )
    assert restock.status_code == 200

    inside = client.get(
        "/api/v1/inventory/movements",
        query_string={
            "from": (now - timedelta(hours=1)).isoformat(),
            "to": (now + timedelta(hours=1)).isoformat(),
        },
        headers=owner_headers,
    )
    assert inside.status_code == 200
    rows = inside.get_json()["movements"]
    assert len(rows) == 1
    assert rows[0]["reason"] == "restock"

    outside = client.get(
        "/api/v1/inventory/movements",
        query_string={
            "from": (now + timedelta(hours=1)).isoformat(),
            "to": (now + timedelta(hours=2)).isoformat(),
        },
        headers=owner_headers,
    )
    assert outside.status_code == 200
    assert outside.get_json()["movements"] == []

    invalid = client.get(
        "/api/v1/inventory/movements",
        query_string={"from": "not-a-date"},
        headers=owner_headers,
    )
    assert invalid.status_code == 422
