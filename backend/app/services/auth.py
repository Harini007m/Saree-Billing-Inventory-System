import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from functools import wraps
from typing import Callable

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from flask import current_app, g, request

from app.extensions import db
from app.models import User
from app.services.errors import AuthError, ForbiddenError, RateLimitError

_password_hasher = PasswordHasher()
_login_attempts: dict[str, deque[float]] = defaultdict(deque)


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    """Verify plaintext password against stored Argon2 hash."""
    try:
        return _password_hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def clear_rate_limits() -> None:
    """Reset in-memory login rate limits (primarily for tests)."""
    _login_attempts.clear()


def check_login_rate_limit(key: str) -> None:
    """Enforce sliding-window rate limit on login attempts."""
    max_attempts = current_app.config["LOGIN_RATE_LIMIT_MAX_ATTEMPTS"]
    window = current_app.config["LOGIN_RATE_LIMIT_WINDOW_SECONDS"]
    now = time.monotonic()
    bucket = _login_attempts[key]
    while bucket and now - bucket[0] > window:
        bucket.popleft()
    if len(bucket) >= max_attempts:
        raise RateLimitError("Too many login attempts. Please wait and try again.")
    bucket.append(now)


def create_token(user: User, token_type: str) -> str:
    """Generate a signed JWT access or refresh token for the user."""
    now = datetime.now(timezone.utc)
    expires = (
        current_app.config["JWT_ACCESS_EXPIRES"]
        if token_type == "access"
        else current_app.config["JWT_REFRESH_EXPIRES"]
    )
    payload = {
        "sub": str(user.id),
        "username": user.username,
        "role": user.role,
        "type": token_type,
        "iat": int(now.timestamp()),
        "exp": int((now + expires).timestamp()),
    }
    return jwt.encode(payload, current_app.config["JWT_SECRET_KEY"], algorithm="HS256")


def decode_token(token: str, expected_type: str) -> dict:
    """Decode and validate a JWT of the expected token type."""
    try:
        payload = jwt.decode(
            token, current_app.config["JWT_SECRET_KEY"], algorithms=["HS256"]
        )
    except jwt.ExpiredSignatureError as exc:
        raise AuthError("Session expired. Please sign in again.") from exc
    except jwt.InvalidTokenError as exc:
        raise AuthError("Invalid authentication token.") from exc

    if payload.get("type") != expected_type:
        raise AuthError("Invalid token type.")
    return payload


def authenticate_user(username: str, password: str, client_ip: str) -> User:
    """Authenticate an active user with rate limiting."""
    check_login_rate_limit(f"{client_ip}:{username.lower()}")
    user = db.session.scalar(db.select(User).where(User.username == username.strip()))
    if not user or not user.active or not verify_password(user.password_hash, password):
        raise AuthError("Invalid username or password.")
    return user


def get_current_user() -> User:
    """Load the authenticated user from the Bearer access token."""
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise AuthError("Authentication required.")
    token = auth_header[7:].strip()
    if not token:
        raise AuthError("Authentication required.")

    payload = decode_token(token, "access")
    user = db.session.get(User, int(payload["sub"]))
    if not user or not user.active:
        raise AuthError("User account is inactive or missing.")
    return user


def require_auth(fn: Callable) -> Callable:
    """Protect a route so any authenticated active user may access it."""

    @wraps(fn)
    def wrapper(*args, **kwargs):
        g.current_user = get_current_user()
        return fn(*args, **kwargs)

    return wrapper


def require_role(*roles: str) -> Callable:
    """Protect a route so only users with one of the specified roles may access it."""

    def decorator(fn: Callable) -> Callable:
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = get_current_user()
            if user.role not in roles:
                raise ForbiddenError("You do not have permission to perform this action.")
            g.current_user = user
            return fn(*args, **kwargs)

        return wrapper

    return decorator
