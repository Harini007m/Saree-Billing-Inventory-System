import pytest

from app import create_app
from app.config import TestConfig
from app.extensions import db
from app.seed import seed_database
from app.services.auth import clear_rate_limits


@pytest.fixture()
def app():
    clear_rate_limits()
    flask_app = create_app(TestConfig)
    with flask_app.app_context():
        db.create_all()
        seed_database()
        yield flask_app
        db.session.remove()
        db.drop_all()


@pytest.fixture()
def client(app):
    return app.test_client()


def login_headers(client, username: str, password: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200, resp.get_json()
    token = resp.get_json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def owner_headers(client):
    return login_headers(client, "owner", "owner123")


@pytest.fixture()
def staff_headers(client):
    return login_headers(client, "staff", "staff123")
