from datetime import datetime
from zoneinfo import ZoneInfo

from app.extensions import db
from app.models import Category, Material

IST = ZoneInfo("Asia/Kolkata")


def test_daily_monthly_and_inventory_reports_exclude_voids(client, owner_headers, app):
    with app.app_context():
        saree_cat = db.session.scalar(db.select(Category).where(Category.name == "Saree"))
        cotton = db.session.scalar(
            db.select(Material).where(Material.category_id == saree_cat.id, Material.name == "Cotton")
        )
        cat_id, mat_id = saree_cat.id, cotton.id

    # Bill 1: ₹1,000, ₹100 discount -> ₹900 taxable + 5% GST (₹45) = ₹945
    b1 = client.post(
        "/api/v1/sales",
        json={
            "discount_type": "flat",
            "discount_value": 100,
            "gst_enabled": True,
            "gst_rate_bps": 500,
            "gst_inclusive": False,
            "items": [{"category_id": cat_id, "material_id": mat_id, "quantity": 1, "amount_paise": 100000}],
            "payments": [{"mode": "cash", "amount_paise": 94500}],
            "cash_received_paise": 94500,
        },
        headers=owner_headers,
    )
    assert b1.status_code == 201

    # Bill 2: ₹2,000, then voided -> should NOT be counted in reports
    b2 = client.post(
        "/api/v1/sales",
        json={
            "gst_enabled": False,
            "items": [{"category_id": cat_id, "material_id": mat_id, "quantity": 1, "amount_paise": 200000}],
            "payments": [{"mode": "cash", "amount_paise": 200000}],
            "cash_received_paise": 200000,
        },
        headers=owner_headers,
    )
    assert b2.status_code == 201
    b2_id = b2.get_json()["sale"]["id"]
    assert (
        client.post(
            f"/api/v1/sales/{b2_id}/void",
            json={"reason": "Test void"},
            headers=owner_headers,
        ).status_code
        == 200
    )

    today_ist = datetime.now(IST).date().isoformat()
    month_ist = today_ist[:7]

    daily = client.get(f"/api/v1/reports/daily?date={today_ist}", headers=owner_headers)
    assert daily.status_code == 200
    d_data = daily.get_json()
    assert d_data["bill_count"] == 1
    assert d_data["total_revenue_paise"] == 94500
    assert d_data["discount_summary"]["total_discount_paise"] == 10000
    assert d_data["gst_summary"]["total_gst_paise"] == 4500

    monthly = client.get(f"/api/v1/reports/monthly?month={month_ist}", headers=owner_headers)
    assert monthly.status_code == 200
    m_data = monthly.get_json()
    assert m_data["bill_count"] == 1
    assert m_data["total_revenue_paise"] == 94500
    assert len(m_data["daily_breakdown"]) == 1

    # Lower stock of one item below threshold and verify inventory report flags it
    client.post(
        "/api/v1/inventory/adjust",
        json={
            "category_id": cat_id,
            "material_id": mat_id,
            "mode": "correct",
            "quantity": 2,
            "note": "Low count check",
        },
        headers=owner_headers,
    )
    inv_rep = client.get("/api/v1/reports/inventory", headers=owner_headers)
    assert inv_rep.status_code == 200
    i_data = inv_rep.get_json()
    assert i_data["low_stock_count"] >= 1
    assert any(item["material_name"] == "Cotton" for item in i_data["low_stock_items"])
