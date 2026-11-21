
from app import app


def test_home():
    tester = app.test_client()
    response = tester.get("/")

    assert response.status_code == 200
    assert response.json["status"] == "running"


def test_health():
    tester = app.test_client()
    response = tester.get("/health")

    assert response.status_code == 200
    assert response.json["status"] == "healthy"


def test_message():
    tester = app.test_client()
    response = tester.get("/api/message")

    assert response.status_code == 200
    assert response.json["status"] == "success"
