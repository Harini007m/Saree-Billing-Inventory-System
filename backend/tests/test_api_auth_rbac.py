def test_health_and_metrics(client):
    h = client.get("/health")
    assert h.status_code == 200
    assert h.get_json()["status"] == "healthy"

    m = client.get("/metrics")
    assert m.status_code == 200
    assert b"http_requests_total" in m.data


def test_auth_refresh_and_rbac(client, owner_headers, staff_headers):
    # Unauthenticated access blocked
    assert client.get("/api/v1/catalog").status_code == 401

    # Staff can view catalog and customers, but cannot access owner-only endpoints
    assert client.get("/api/v1/catalog", headers=staff_headers).status_code == 200
    assert client.get("/api/v1/reports/daily", headers=staff_headers).status_code == 403
    assert client.get("/api/v1/reports/inventory", headers=staff_headers).status_code == 403
    assert client.get("/api/v1/inventory/movements", headers=staff_headers).status_code == 403
    assert client.get("/api/v1/users", headers=staff_headers).status_code == 403
    assert (
        client.post(
            "/api/v1/categories",
            json={"name": "Dupatta", "kind": "other", "default_unit": "piece"},
            headers=staff_headers,
        ).status_code
        == 403
    )

    # Owner can manage catalog and users
    cat_resp = client.post(
        "/api/v1/categories",
        json={"name": "Dupatta", "kind": "other", "default_unit": "piece"},
        headers=owner_headers,
    )
    assert cat_resp.status_code == 201

    user_resp = client.post(
        "/api/v1/users",
        json={
            "name": "Cashier 2",
            "username": "cashier2",
            "password": "password123",
            "role": "staff",
        },
        headers=owner_headers,
    )
    assert user_resp.status_code == 201

    # Refresh token flow via cookie
    login = client.post(
        "/api/v1/auth/login",
        json={"username": "cashier2", "password": "password123"},
    )
    assert login.status_code == 200
    refreshed = client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 200
    assert "access_token" in refreshed.get_json()
