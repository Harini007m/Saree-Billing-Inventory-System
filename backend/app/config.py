import os
from datetime import timedelta


class Config:
    """Base configuration driven by environment variables."""

    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-change-in-production")
    JWT_SECRET_KEY = os.environ.get("JWT_SECRET_KEY", SECRET_KEY)
    JWT_ACCESS_EXPIRES = timedelta(
        minutes=int(os.environ.get("JWT_ACCESS_MINUTES", "15"))
    )
    JWT_REFRESH_EXPIRES = timedelta(
        days=int(os.environ.get("JWT_REFRESH_DAYS", "7"))
    )
    REFRESH_COOKIE_NAME = os.environ.get("REFRESH_COOKIE_NAME", "sb_refresh_token")
    COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "false").lower() == "true"

    SQLALCHEMY_DATABASE_URI = os.environ.get(
        "DATABASE_URL",
        "postgresql+psycopg://saree_user:saree_pass@localhost:5432/saree_billing",
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
    }

    DEFAULT_ADMIN_USERNAME = os.environ.get("DEFAULT_ADMIN_USERNAME", "owner")
    DEFAULT_ADMIN_PASSWORD = os.environ.get("DEFAULT_ADMIN_PASSWORD", "owner123")
    DEFAULT_STAFF_USERNAME = os.environ.get("DEFAULT_STAFF_USERNAME", "staff")
    DEFAULT_STAFF_PASSWORD = os.environ.get("DEFAULT_STAFF_PASSWORD", "staff123")

    LOGIN_RATE_LIMIT_MAX_ATTEMPTS = int(
        os.environ.get("LOGIN_RATE_LIMIT_MAX_ATTEMPTS", "15")
    )
    LOGIN_RATE_LIMIT_WINDOW_SECONDS = int(
        os.environ.get("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "60")
    )


class TestConfig(Config):
    """Configuration for automated unit and API tests."""

    TESTING = True
    SQLALCHEMY_DATABASE_URI = os.environ.get("TEST_DATABASE_URL", "sqlite:///:memory:")
    SQLALCHEMY_ENGINE_OPTIONS = {}
    SECRET_KEY = "test-secret-key-for-unit-tests-only"
    JWT_SECRET_KEY = "test-jwt-secret-key-for-unit-tests"
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 100
