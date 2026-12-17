from datetime import datetime
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def test_full_shop_lifecycle_integration(client, owner_headers, staff_headers):
    """
    End-to-end business lifecycle:
    Owner configures custom material -> restocks -> Staff bills Saree + Fabric (cm)
    with discount & GST -> customer lookup -> daily & inventory reports -> Owner voids ->
    stock and reports return to original state.
    """
    catalog = client.get("/api/v1/catalog", headers=owner_headers).get_json()
    saree_cat = next(c for c in catalog["categories"] if c["name"] == "Saree")
    fabric_cat = next(c for c in catalog["categories"] if c["name"] == "Fabric")
    cotton_fab = next(
        m
        for m in catalog["materials"]
        if m["category_id"] == fabric_cat["id"] and m["name"] == "Cotton"
    )

    # 1. Owner adds a custom saree material and restocks it
    custom_mat = client.post(
        "/api/v1/materials",
        json={
            "category_id": saree_cat["id"],
            "name": "Organza",
            "default_price_paise": 220000,
            "default_rate_per_metre_paise": 0,
            "track_stock": True,
        },
        headers=owner_headers,
    )
    assert custom_mat.status_code == 201
    organza_id = custom_mat.get_json()["material"]["id"]

    restock = client.post(
        "/api/v1/inventory/adjust",
        json={
            "category_id": saree_cat["id"],
            "material_id": organza_id,
            "mode": "add",
            "quantity": 10,
            "note": "Opening stock for Organza",
        },
        headers=owner_headers,
    )
    assert restock.status_code == 200
    assert restock.get_json()["inventory"]["quantity"] == 10.0

    # 2. Staff sells 1 Organza saree (overridden to ₹2,000) + 250 cm Cotton fabric (₹120/m = ₹300)
    # Subtotal = ₹2,300 -> 10% discount = ₹230 -> Taxable = ₹2,070 -> 5% GST = ₹103.50 -> Total = ₹2,173.50
    sale_resp = client.post(
        "/api/v1/sales",
        json={
            "idempotency_key": "e2e-flow-1",
            "customer_name": "Kavitha",
            "customer_phone": "9123456789",
            "discount_type": "percent",
            "discount_value": 10,
            "gst_enabled": True,
            "gst_rate_bps": 500,
            "gst_inclusive": False,
            "items": [
                {
                    "category_id": saree_cat["id"],
                    "material_id": organza_id,
                    "quantity": 1,
                    "unit": "piece",
                    "amount_paise": 200000,
                },
                {
                    "category_id": fabric_cat["id"],
                    "material_id": cotton_fab["id"],
                    "quantity": 250,
                    "unit": "cm",
                },
            ],
            "payments": [{"mode": "cash", "amount_paise": 217350}],
            "cash_received_paise": 217350,
        },
        headers=staff_headers,
    )
    assert sale_resp.status_code == 201, sale_resp.get_json()
    sale = sale_resp.get_json()["sale"]
    assert sale["subtotal_paise"] == 230000
    assert sale["discount_paise"] == 23000
    assert sale["gst_paise"] == 10350
    assert sale["total_paise"] == 217350

    # 3. Customer history reflects the bill
    cust_lookup = client.get("/api/v1/customers?phone=9123456789", headers=staff_headers).get_json()
    cust_id = cust_lookup["customers"][0]["id"]
    cust_sales = client.get(f"/api/v1/customers/{cust_id}/sales", headers=staff_headers).get_json()
    assert len(cust_sales["sales"]) == 1
    assert cust_sales["sales"][0]["bill_no"] == sale["bill_no"]

    # 4. Daily report reflects exact revenue, discount, and GST
    today = datetime.now(IST).date().isoformat()
    daily = client.get(f"/api/v1/reports/daily?date={today}", headers=owner_headers).get_json()
    assert daily["bill_count"] == 1
    assert daily["total_revenue_paise"] == 217350
    assert daily["discount_summary"]["total_discount_paise"] == 23000
    assert daily["gst_summary"]["total_gst_paise"] == 10350

    # 5. Inventory balances deducted (Organza 10 -> 9, Cotton Fabric 40 -> 37.5)
    inv_rows = client.get("/api/v1/inventory", headers=owner_headers).get_json()["inventory"]
    org_inv = next(r for r in inv_rows if r["material_id"] == organza_id)
    fab_inv = next(r for r in inv_rows if r["material_id"] == cotton_fab["id"])
    assert org_inv["quantity"] == 9.0
    assert fab_inv["quantity"] == 37.5

    # 6. Staff cannot void; Owner voids and stock + reports revert
    assert (
        client.post(
            f"/api/v1/sales/{sale['id']}/void",
            json={"reason": "Staff attempt"},
            headers=staff_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/sales/{sale['id']}/void",
            json={"reason": "Returned at counter"},
            headers=owner_headers,
        ).status_code
        == 200
    )

    inv_after = client.get("/api/v1/inventory", headers=owner_headers).get_json()["inventory"]
    org_after = next(r for r in inv_after if r["material_id"] == organza_id)
    fab_after = next(r for r in inv_after if r["material_id"] == cotton_fab["id"])
    assert org_after["quantity"] == 10.0
    assert fab_after["quantity"] == 40.0

    daily_after = client.get(f"/api/v1/reports/daily?date={today}", headers=owner_headers).get_json()
    assert daily_after["bill_count"] == 0
    assert daily_after["total_revenue_paise"] == 0
