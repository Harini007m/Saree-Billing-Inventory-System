import time
import click
from flask import Flask, g, jsonify, request

from app.api.auth import auth_bp
from app.api.catalog import catalog_bp
from app.api.customers import customers_bp
from app.api.health import health_bp
from app.api.inventory import inventory_bp
from app.api.reports import reports_bp
from app.api.sales import sales_bp
from app.api.settings import settings_bp
from app.config import Config
from app.extensions import db
from app.metrics import HTTP_REQUEST_COUNT, HTTP_REQUEST_LATENCY
from app.seed import seed_database
from app.services.errors import AppError


def create_app(config_object=Config) -> Flask:
    """Create and configure the Flask application instance."""
    app = Flask(__name__)
    app.config.from_object(config_object)

    db.init_app(app)

    # Register blueprints
    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(catalog_bp)
    app.register_blueprint(sales_bp)
    app.register_blueprint(customers_bp)
    app.register_blueprint(inventory_bp)
    app.register_blueprint(reports_bp)
    app.register_blueprint(settings_bp)

    @app.before_request
    def start_timer():
        g._req_start = time.perf_counter()

    @app.after_request
    def record_metrics(response):
        endpoint = request.endpoint or "unknown"
        if endpoint != "health.metrics":
            HTTP_REQUEST_COUNT.labels(
                method=request.method,
                endpoint=endpoint,
                status=str(response.status_code),
            ).inc()
            start = getattr(g, "_req_start", None)
            if start is not None:
                HTTP_REQUEST_LATENCY.labels(
                    method=request.method, endpoint=endpoint
                ).observe(time.perf_counter() - start)
        return response

    @app.errorhandler(AppError)
    def handle_app_error(err: AppError):
        payload = {"error": err.code, "message": err.message}
        if err.details is not None:
            payload["details"] = err.details
        return jsonify(payload), err.status_code

    @app.errorhandler(404)
    def handle_404(_err):
        return jsonify({"error": "not_found", "message": "Resource not found."}), 404

    @app.errorhandler(405)
    def handle_405(_err):
        return jsonify({"error": "method_not_allowed", "message": "Method not allowed."}), 405

    @app.cli.command("seed-db")
    def seed_db_command():
        """Seed initial catalog, settings, and default users."""
        seed_database()
        click.echo("Database seeded successfully.")

    return app
