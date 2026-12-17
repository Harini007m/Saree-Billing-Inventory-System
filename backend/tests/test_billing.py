from decimal import Decimal
import pytest

from app.extensions import db
from app.models import Category, Material
from app.services.billing import compute_bill_totals, compute_line_amounts
from app.services.errors import ValidationError


def test_line_amount_saree_and_override():
    res = compute_line_amounts(
        category_kind="saree",
        quantity=Decimal("1"),
        unit="piece",
        default_price_paise=120000,
        default_rate_per_metre_paise=0,
        amount_paise=115000,
    )
    assert res.estimated_paise == 120000
    assert res.amount_paise == 115000


def test_line_amount_fabric_metres_and_cm():
    m_res = compute_line_amounts(
        category_kind="fabric",
        quantity=Decimal("2.00"),
        unit="metre",
        default_price_paise=0,
        default_rate_per_metre_paise=10000,
    )
    assert m_res.estimated_paise == 20000
    assert m_res.amount_paise == 20000

    cm_res = compute_line_amounts(
        category_kind="fabric",
        quantity=Decimal("150"),
        unit="cm",
        default_price_paise=0,
        default_rate_per_metre_paise=12000,
    )
    assert cm_res.estimated_paise == 18000
    assert cm_res.amount_paise == 18000


def test_worked_examples_discount_and_gst():
    # ₹1,200 + ₹2,500 + (2m * ₹100 = ₹200) = ₹3,900 (390000 paise)
    flat = compute_bill_totals(
        subtotal_paise=390000,
        discount_type="flat",
        discount_value=Decimal("100"),
        gst_enabled=False,
        gst_rate_bps=0,
        gst_inclusive=False,
    )
    assert flat.discount_paise == 10000
    assert flat.total_paise == 380000

    pct = compute_bill_totals(
        subtotal_paise=390000,
        discount_type="percent",
        discount_value=Decimal("5"),
        gst_enabled=False,
        gst_rate_bps=0,
        gst_inclusive=False,
    )
    assert pct.discount_paise == 19500
    assert pct.total_paise == 370500

    gst_excl = compute_bill_totals(
        subtotal_paise=390000,
        discount_type="flat",
        discount_value=Decimal("100"),
        gst_enabled=True,
        gst_rate_bps=500,
        gst_inclusive=False,
    )
    assert gst_excl.taxable_paise == 380000
    assert gst_excl.gst_paise == 19000
    assert gst_excl.total_paise == 399000

    gst_incl = compute_bill_totals(
        subtotal_paise=390000,
        discount_type="flat",
        discount_value=Decimal("100"),
        gst_enabled=True,
        gst_rate_bps=500,
        gst_inclusive=True,
    )
    assert gst_incl.total_paise == 380000
    assert gst_incl.taxable_paise + gst_incl.gst_paise == 380000


def test_discount_exceeding_subtotal_rejected():
    with pytest.raises(ValidationError):
        compute_bill_totals(
            subtotal_paise=10000,
            discount_type="flat",
            discount_value=Decimal("150"),
            gst_enabled=False,
            gst_rate_bps=0,
            gst_inclusive=False,
        )


def test_create_sale_e2e_idempotency_and_snapshot_immutability(client, owner_headers, app):
    with app.app_context():
        saree_cat = db.session.scalar(db.select(Category).where(Category.name == "Saree"))
        fabric_cat = db.session.scalar(db.select(Category).where(Category.name == "Fabric"))
        silk_mat = db.session.scalar(
            db.select(Material).where(Material.category_id == saree_cat.id, Material.name == "Silk")
        )
        cotton_fab = db.session.scalar(
            db.select(Material).where(Material.category_id == fabric_cat.id, Material.name == "Cotton")
        )
        saree_cat_id, fabric_cat_id = saree_cat.id, fabric_cat.id
        silk_id, cotton_fab_id = silk_mat.id, cotton_fab.id

    payload = {
        "idempotency_key": "bill-req-001",
        "customer_name": "Meenakshi",
        "customer_phone": "9876501234",
        "discount_type": "flat",
        "discount_value": 100,
        "gst_enabled": True,
        "gst_rate_bps": 500,
        "gst_inclusive": False,
        "items": [
            {
                "category_id": saree_cat_id,
                "material_id": silk_id,
                "quantity": 1,
                "unit": "piece",
                "amount_paise": 370000,
                "option_names": "Party wear",
            },
            {
                "category_id": fabric_cat_id,
                "material_id": cotton_fab_id,
                "quantity": 2,
                "unit": "metre",
                "rate_paise": 10000,
            },
        ],
    }

    payload["payments"] = [{"mode": "cash", "amount_paise": 399000}]
    payload["cash_received_paise"] = 399000
    r1 = client.post("/api/v1/sales", json=payload, headers=owner_headers)
    assert r1.status_code == 201, r1.get_json()
    sale = r1.get_json()["sale"]
    assert sale["bill_no"] == "SB-000001"
    assert sale["subtotal_paise"] == 390000
    assert sale["discount_paise"] == 10000
    assert sale["gst_paise"] == 19000
    assert sale["total_paise"] == 399000

    # Retrying with same idempotency_key returns existing bill without duplicate creation
    r2 = client.post("/api/v1/sales", json=payload, headers=owner_headers)
    assert r2.status_code == 200
    assert r2.get_json()["deduplicated"] is True
    assert r2.get_json()["sale"]["id"] == sale["id"]

    # Changing material name/price later must NOT change saved invoice snapshot
    upd = client.put(
        f"/api/v1/materials/{silk_id}",
        json={
            "category_id": saree_cat_id,
            "name": "Pure Silk Renamed",
            "default_price_paise": 999900,
            "default_rate_per_metre_paise": 0,
            "track_stock": True,
            "active": True,
        },
        headers=owner_headers,
    )
    assert upd.status_code == 200

    inv_resp = client.get(f"/api/v1/sales/{sale['id']}", headers=owner_headers)
    assert inv_resp.status_code == 200
    fetched = inv_resp.get_json()["sale"]
    assert fetched["items"][0]["material_name"] == "Silk"
    assert fetched["items"][0]["amount_paise"] == 370000


def test_walkin_and_invalid_phone(client, staff_headers, app):
    with app.app_context():
        saree_cat = db.session.scalar(db.select(Category).where(Category.name == "Saree"))
        cotton = db.session.scalar(
            db.select(Material).where(Material.category_id == saree_cat.id, Material.name == "Cotton")
        )
        cat_id, mat_id = saree_cat.id, cotton.id

    bad_phone = client.post(
        "/api/v1/sales",
        json={
            "customer_phone": "12345",
            "items": [{"category_id": cat_id, "material_id": mat_id, "quantity": 1}],
            "payments": [{"mode": "cash", "amount_paise": 89250}],
            "cash_received_paise": 89250,
        },
        headers=staff_headers,
    )
    assert bad_phone.status_code == 422

    walkin = client.post(
        "/api/v1/sales",
        json={
            "items": [{"category_id": cat_id, "material_id": mat_id, "quantity": 1}],
            "payments": [{"mode": "cash", "amount_paise": 89250}],
            "cash_received_paise": 89250,
        },
        headers=staff_headers,
    )
    assert walkin.status_code == 201
    assert walkin.get_json()["sale"]["customer_name"] == "Walk-in"
