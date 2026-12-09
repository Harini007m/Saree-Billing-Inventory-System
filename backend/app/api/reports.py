from flask import Blueprint, jsonify, request

from app.services.auth import require_role
from app.services.reports import (
    get_daily_report,
    get_inventory_report,
    get_monthly_report,
)

reports_bp = Blueprint("reports", __name__, url_prefix="/api/v1/reports")


@reports_bp.get("/daily")
@require_role("owner")
def daily_report():
    return jsonify(get_daily_report(request.args.get("date")))


@reports_bp.get("/monthly")
@require_role("owner")
def monthly_report():
    return jsonify(get_monthly_report(request.args.get("month")))


@reports_bp.get("/inventory")
@require_role("owner")
def inventory_report():
    return jsonify(get_inventory_report())
