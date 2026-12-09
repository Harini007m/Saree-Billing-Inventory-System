from flask import Blueprint, current_app, g, jsonify, make_response, request

from app.extensions import db
from app.models import User
from app.schemas import LoginRequest, parse_json
from app.services.auth import (
    authenticate_user,
    create_token,
    decode_token,
    require_auth,
)
from app.services.errors import AuthError
from app.api.serializers import serialize_user

auth_bp = Blueprint("auth", __name__, url_prefix="/api/v1/auth")


def _set_refresh_cookie(response, token: str) -> None:
    response.set_cookie(
        current_app.config["REFRESH_COOKIE_NAME"],
        value=token,
        httponly=True,
        samesite="Lax",
        secure=current_app.config["COOKIE_SECURE"],
        max_age=int(current_app.config["JWT_REFRESH_EXPIRES"].total_seconds()),
        path="/api/v1/auth",
    )


@auth_bp.post("/login")
def login():
    body = parse_json(LoginRequest, request.get_json(silent=True))
    client_ip = request.remote_addr or "unknown"
    user = authenticate_user(body.username, body.password, client_ip)
    access_token = create_token(user, "access")
    refresh_token = create_token(user, "refresh")

    resp = make_response(
        jsonify({"access_token": access_token, "user": serialize_user(user)})
    )
    _set_refresh_cookie(resp, refresh_token)
    return resp


@auth_bp.post("/refresh")
def refresh():
    cookie_name = current_app.config["REFRESH_COOKIE_NAME"]
    token = request.cookies.get(cookie_name)
    if not token:
        raise AuthError("Refresh token missing.")
    payload = decode_token(token, "refresh")
    user = db.session.get(User, int(payload["sub"]))
    if not user or not user.active:
        raise AuthError("User account is inactive or missing.")
    access_token = create_token(user, "access")
    return jsonify({"access_token": access_token, "user": serialize_user(user)})


@auth_bp.post("/logout")
def logout():
    resp = make_response(jsonify({"status": "logged_out"}))
    resp.delete_cookie(
        current_app.config["REFRESH_COOKIE_NAME"], path="/api/v1/auth"
    )
    return resp


@auth_bp.get("/me")
@require_auth
def me():
    return jsonify({"user": serialize_user(g.current_user)})
