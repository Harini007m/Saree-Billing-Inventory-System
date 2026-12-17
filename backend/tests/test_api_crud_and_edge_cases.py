from decimal import Decimal

from app.extensions import db
from app.models import Category, Inventory, Material, ShopSettings


def test_catalog_crud_and_soft_delete(client, owner_headers):
    # Create category, material, option, update and soft-delete them
    cat = client.post(
        "/api/v1/categories",
        json={"name": "Blouse", "kind": "other", "default_unit": "piece", "sort_order": 5},
        headers=owner_headers,
    )
    assert cat.status_code == 201
    cat_id = cat.get_json()["category"]["id"]

    mat = client.post(
        "/api/v1/materials",
        json={
            "category_id": cat_id,
            "name": "Kalamkari",
            "default_price_paise": 35000,
            "default_rate_per_metre_paise": 0,
            "track_stock": True,
        },
        headers=owner_headers,
    )
    assert mat.status_code == 201
    mat_id = mat.get_json()["material"]["id"]

    opt = client.post(
        "/api/v1/options",
        json={"category_id": cat_id, "name": "Boat neck"},
        headers=owner_headers,
    )
    assert opt.status_code == 201
    opt_id = opt.get_json()["option"]["id"]

    assert (
        client.put(
            f"/api/v1/categories/{cat_id}",
            json={"name": "Blouse & Cuts", "kind": "other", "default_unit": "piece"},
            headers=owner_headers,
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/v1/options/{opt_id}",
            json={"category_id": cat_id, "name": "Princess cut"},
            headers=owner_headers,
        ).status_code
        == 200
    )
    assert client.delete(f"/api/v1/options/{opt_id}", headers=owner_headers).status_code == 200
    assert client.delete(f"/api/v1/materials/{mat_id}", headers=owner_headers).status_code == 200
    assert client.delete(f"/api/v1/categories/{cat_id}", headers=owner_headers).status_code == 200


def test_customers_sales_search_and_shop_settings(client, owner_headers, staff_headers, app):
    # Create and lookup customer
    c_resp = client.post(
        "/api/v1/customers",
        json={"name": "Ananya", "phone": "9988776655"},
        headers=staff_headers,
    )
    assert c_resp.status_code == 201
    cust_id = c_resp.get_json()["customer"]["id"]

    assert client.get(f"/api/v1/customers/{cust_id}", headers=staff_headers).status_code == 200
    assert (
        client.put(
            f"/api/v1/customers/{cust_id}",
            json={"name": "Ananya R", "phone": "9988776655"},
            headers=staff_headers,
        ).status_code
        == 200
    )
    lookup = client.get("/api/v1/customers?phone=9988776655", headers=staff_headers)
    assert lookup.status_code == 200
    assert lookup.get_json()["customers"][0]["name"] == "Ananya R"

    # Update shop settings to allow negative stock & verify GET/PUT
    s_put = client.put(
        "/api/v1/settings/shop",
        json={
            "shop_name": "Kanchipuram Silks",
            "address": "10 Gandhi Road",
            "phone": "9876543210",
            "gstin": "33AAAAA0000A1Z5",
            "gst_enabled": True,
            "default_gst_rate_bps": 500,
            "gst_inclusive": False,
            "allow_negative_stock": True,
            "default_low_stock_threshold": 5,
            "invoice_footer": "Visit again!",
        },
        headers=owner_headers,
    )
    assert s_put.status_code == 200
    assert s_put.get_json()["shop_settings"]["allow_negative_stock"] is True

    with app.app_context():
        saree_cat = db.session.scalar(db.select(Category).where(Category.name == "Saree"))
        silk = db.session.scalar(
            db.select(Material).where(Material.category_id == saree_cat.id, Material.name == "Silk")
        )
        opt = db.session.scalar(db.select(ShopSettings))
        assert opt.shop_name == "Kanchipuram Silks"
        cat_id, mat_id = saree_cat.id, silk.id

    # Sell 20 silk sarees (seeded is 12) -> negative stock allowed with warning
    sale = client.post(
        "/api/v1/sales",
        json={
            "customer_name": "Ananya R",
            "customer_phone": "9988776655",
            "items": [{"category_id": cat_id, "material_id": mat_id, "quantity": 20}],
            "payments": [{"mode": "cash", "amount_paise": 9450000}],
            "cash_received_paise": 9450000,
        },
        headers=staff_headers,
    )
    assert sale.status_code == 201
    assert any(w["type"] == "negative_stock" for w in sale.get_json()["warnings"])

    with app.app_context():
        inv = db.session.scalar(
            db.select(Inventory).where(
                Inventory.category_id == cat_id, Inventory.material_id == mat_id
            )
        )
        assert inv.quantity == Decimal("-8.00")

    # Customer purchase history & sales search
    hist = client.get(f"/api/v1/customers/{cust_id}/sales", headers=staff_headers)
    assert hist.status_code == 200
    assert len(hist.get_json()["sales"]) == 1

    search = client.get("/api/v1/sales?q=Ananya", headers=staff_headers)
    assert search.status_code == 200
    assert len(search.get_json()["sales"]) == 1

    # Inventory list and user patch
    assert client.get("/api/v1/inventory", headers=staff_headers).status_code == 200
    users = client.get("/api/v1/users", headers=owner_headers).get_json()["users"]
    staff_id = next(u["id"] for u in users if u["role"] == "staff")
    assert (
        client.patch(
            f"/api/v1/users/{staff_id}",
            json={"name": "Senior Staff"},
            headers=owner_headers,
        ).status_code
        == 200
    )
