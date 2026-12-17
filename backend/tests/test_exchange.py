from app.extensions import db
from app.models import Inventory, StockMovement


def _catalog(client, headers):
    data = client.get("/api/v1/catalog", headers=headers).get_json()
    saree = next(c for c in data["categories"] if c["name"] == "Saree")
    cotton = next(
        m
        for m in data["materials"]
        if m["category_id"] == saree["id"] and m["name"] == "Cotton"
    )
    silk = next(
        m
        for m in data["materials"]
        if m["category_id"] == saree["id"] and m["name"] == "Silk"
    )
    return saree, cotton, silk


def _create_bill(
    client, headers, category_id, material_id, amount_paise, quantity=1, **extra
):
    body = {
        "gst_enabled": False,
        "items": [
            {
                "category_id": category_id,
                "material_id": material_id,
                "quantity": quantity,
                "amount_paise": amount_paise,
            }
        ],
        "payments": [{"mode": "cash", "amount_paise": amount_paise}],
        "cash_received_paise": amount_paise,
    }
    body.update(extra)
    return client.post("/api/v1/sales", json=body, headers=headers)


def _inv_qty(app, material_id):
    with app.app_context():
        inv = db.session.scalar(
            db.select(Inventory).where(Inventory.material_id == material_id)
        )
        return float(inv.quantity)


def test_exchange_partial_return_creates_difference_bill_and_restores_stock(
    client, owner_headers, staff_headers, app
):
    saree, cotton, silk = _catalog(client, owner_headers)

    original_resp = _create_bill(
        client,
        owner_headers,
        saree["id"],
        cotton["id"],
        250000,
    )
    assert original_resp.status_code == 201
    original = original_resp.get_json()["sale"]
    item_id = original["items"][0]["id"]
    assert _inv_qty(app, cotton["id"]) == 24.0

    exchange_resp = client.post(
        f"/api/v1/sales/{original['id']}/exchange",
        json={
            "return_items": [{"sale_item_id": item_id, "quantity": 1}],
            "items": [
                {
                    "category_id": saree["id"],
                    "material_id": silk["id"],
                    "quantity": 1,
                    "amount_paise": 310000,
                }
            ],
            "gst_enabled": False,
            "payments": [{"mode": "cash", "amount_paise": 60000}],
            "cash_received_paise": 60000,
            "reason": "Returned Cotton, took Silk",
        },
        headers=owner_headers,
    )
    assert exchange_resp.status_code == 201, exchange_resp.get_json()
    data = exchange_resp.get_json()
    exchange = data["exchange"]
    new_sale = data["new_sale"]

    assert exchange["exchange_no"].startswith("EX-")
    assert exchange["return_credit_paise"] == 250000
    assert exchange["new_total_paise"] == 310000
    assert exchange["net_payable_paise"] == 60000
    assert exchange["items"][0]["credit_paise"] == 250000
    assert new_sale["total_paise"] == 310000
    assert new_sale["exchange_credit_paise"] == 250000
    assert sum(p["amount_paise"] for p in new_sale["payments"]) == 60000
    assert data["original_sale"]["status"] == "saved"

    # Returned stock comes back, replacement stock is deducted.
    assert _inv_qty(app, cotton["id"]) == 25.0
    assert _inv_qty(app, silk["id"]) == 11.0
    with app.app_context():
        assert db.session.scalar(
            db.select(StockMovement.id).where(
                StockMovement.reason == "return",
                StockMovement.sale_id == original["id"],
            )
        ) is not None
        assert db.session.scalar(
            db.select(StockMovement.id).where(
                StockMovement.reason == "sale",
                StockMovement.sale_id == new_sale["id"],
            )
        ) is not None

    # Reports keep the original sale but disclose the return separately.
    from datetime import datetime
    from zoneinfo import ZoneInfo

    today = datetime.now(ZoneInfo("Asia/Kolkata")).date().isoformat()
    daily = client.get(f"/api/v1/reports/daily?date={today}", headers=owner_headers).get_json()
    assert daily["bill_count"] == 2
    assert daily["total_revenue_paise"] == 560000
    assert daily["returns_summary"]["exchange_count"] == 1
    assert daily["returns_summary"]["return_credit_paise"] == 250000
    assert daily["net_revenue_paise"] == 310000

    monthly = client.get(
        f"/api/v1/reports/monthly?month={today[:7]}", headers=owner_headers
    ).get_json()
    assert monthly["returns_summary"]["return_credit_paise"] == 250000

    reports = client.get(
        f"/api/v1/reports/exchanges?from={today}&to={today}", headers=owner_headers
    ).get_json()
    assert reports["exchange_count"] == 1
    assert reports["exchanges"][0]["new_sale_id"] == new_sale["id"]

    day_close = client.get(
        f"/api/v1/reports/day-close?date={today}", headers=owner_headers
    ).get_json()
    assert day_close["totals"]["cash_expected_paise"] == 310000
    assert day_close["exchange_count"] == 1
    assert day_close["return_credit_paise"] == 250000

    bill_exchanges = client.get(
        f"/api/v1/sales/{original['id']}/exchanges", headers=staff_headers
    ).get_json()
    assert len(bill_exchanges["exchanges"]) == 1


def test_exchange_blocks_refund_and_over_return(client, owner_headers):
    saree, cotton, silk = _catalog(client, owner_headers)

    original = _create_bill(
        client, owner_headers, saree["id"], cotton["id"], 250000
    ).get_json()["sale"]
    item_id = original["items"][0]["id"]

    # Returned value greater than replacement value would require a cash refund.
    refund = client.post(
        f"/api/v1/sales/{original['id']}/exchange",
        json={
            "return_items": [{"sale_item_id": item_id, "quantity": 1}],
            "items": [
                {
                    "category_id": saree["id"],
                    "material_id": silk["id"],
                    "quantity": 1,
                    "amount_paise": 200000,
                }
            ],
            "gst_enabled": False,
        },
        headers=owner_headers,
    )
    assert refund.status_code == 422
    assert "Refunds are not supported" in refund.get_json()["message"]

    # Cannot return more than was billed.
    over_return = client.post(
        f"/api/v1/sales/{original['id']}/exchange",
        json={
            "return_items": [{"sale_item_id": item_id, "quantity": 2}],
            "items": [
                {
                    "category_id": saree["id"],
                    "material_id": silk["id"],
                    "quantity": 1,
                    "amount_paise": 500000,
                }
            ],
            "gst_enabled": False,
            "payments": [{"mode": "cash", "amount_paise": 250000}],
            "cash_received_paise": 250000,
        },
        headers=owner_headers,
    )
    assert over_return.status_code == 422

    duplicate = client.post(
        f"/api/v1/sales/{original['id']}/exchange",
        json={
            "return_items": [
                {"sale_item_id": item_id, "quantity": 0.5},
                {"sale_item_id": item_id, "quantity": 0.5},
            ],
            "items": [
                {
                    "category_id": saree["id"],
                    "material_id": silk["id"],
                    "quantity": 1,
                    "amount_paise": 250000,
                }
            ],
            "gst_enabled": False,
        },
        headers=owner_headers,
    )
    assert duplicate.status_code == 422


def test_exchange_equal_value_needs_no_payment(client, owner_headers, app):
    saree, cotton, silk = _catalog(client, owner_headers)

    original_resp = _create_bill(
        client,
        owner_headers,
        saree["id"],
        cotton["id"],
        200000,
        quantity=2,
    )
    assert original_resp.status_code == 201, original_resp.get_json()
    original = original_resp.get_json()["sale"]
    item_id = original["items"][0]["id"]
    assert _inv_qty(app, cotton["id"]) == 23.0

    exchange_resp = client.post(
        f"/api/v1/sales/{original['id']}/exchange",
        json={
            "return_items": [{"sale_item_id": item_id, "quantity": 1}],
            "items": [
                {
                    "category_id": saree["id"],
                    "material_id": silk["id"],
                    "quantity": 1,
                    "amount_paise": 100000,
                }
            ],
            "gst_enabled": False,
        },
        headers=owner_headers,
    )
    assert exchange_resp.status_code == 201, exchange_resp.get_json()
    assert exchange_resp.get_json()["exchange"]["net_payable_paise"] == 0
    assert _inv_qty(app, cotton["id"]) == 24.0
    assert _inv_qty(app, silk["id"]) == 11.0

    # A second exchange can return the remaining unit of the same line.
    second = client.post(
        f"/api/v1/sales/{original['id']}/exchange",
        json={
            "return_items": [{"sale_item_id": item_id, "quantity": 1}],
            "items": [
                {
                    "category_id": saree["id"],
                    "material_id": silk["id"],
                    "quantity": 1,
                    "amount_paise": 150000,
                }
            ],
            "gst_enabled": False,
            "payments": [{"mode": "upi", "amount_paise": 50000}],
        },
        headers=owner_headers,
    )
    assert second.status_code == 201, second.get_json()

    third = client.post(
        f"/api/v1/sales/{original['id']}/exchange",
        json={
            "return_items": [{"sale_item_id": item_id, "quantity": 0.01}],
            "items": [
                {
                    "category_id": saree["id"],
                    "material_id": silk["id"],
                    "quantity": 1,
                    "amount_paise": 150000,
                }
            ],
            "gst_enabled": False,
            "payments": [{"mode": "upi", "amount_paise": 150000}],
        },
        headers=owner_headers,
    )
    assert third.status_code == 422


def test_exchange_is_owner_only_and_not_allowed_on_void_bill(
    client, owner_headers, staff_headers
):
    saree, cotton, silk = _catalog(client, owner_headers)
    original = _create_bill(
        client, owner_headers, saree["id"], cotton["id"], 250000
    ).get_json()["sale"]
    item_id = original["items"][0]["id"]

    payload = {
        "return_items": [{"sale_item_id": item_id, "quantity": 1}],
        "items": [
            {
                "category_id": saree["id"],
                "material_id": silk["id"],
                "quantity": 1,
                "amount_paise": 310000,
            }
        ],
        "gst_enabled": False,
        "payments": [{"mode": "cash", "amount_paise": 60000}],
        "cash_received_paise": 60000,
    }
    assert (
        client.post(
            f"/api/v1/sales/{original['id']}/exchange", json=payload, headers=staff_headers
        ).status_code
        == 403
    )

    assert (
        client.post(
            f"/api/v1/sales/{original['id']}/void",
            json={"reason": "Customer changed mind"},
            headers=owner_headers,
        ).status_code
        == 200
    )
    voided_exchange = client.post(
        f"/api/v1/sales/{original['id']}/exchange", json=payload, headers=owner_headers
    )
    assert voided_exchange.status_code == 409


def test_exchange_allows_partial_payment_as_credit(client, owner_headers):
    saree, cotton, silk = _catalog(client, owner_headers)
    original = _create_bill(
        client, owner_headers, saree["id"], cotton["id"], 250000
    ).get_json()["sale"]
    item_id = original["items"][0]["id"]

    resp = client.post(
        f"/api/v1/sales/{original['id']}/exchange",
        json={
            "return_items": [{"sale_item_id": item_id, "quantity": 1}],
            "items": [
                {
                    "category_id": saree["id"],
                    "material_id": silk["id"],
                    "quantity": 1,
                    "amount_paise": 310000,
                }
            ],
            "gst_enabled": False,
            "payments": [
                {"mode": "cash", "amount_paise": 20000},
                {"mode": "upi", "amount_paise": 10000},
            ],
            "cash_received_paise": 20000,
        },
        headers=owner_headers,
    )
    assert resp.status_code == 201, resp.get_json()
    data = resp.get_json()
    assert data["exchange"]["net_payable_paise"] == 60000
    assert sum(p["amount_paise"] for p in data["new_sale"]["payments"]) == 30000
