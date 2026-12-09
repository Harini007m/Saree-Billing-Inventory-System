#!/bin/sh
set -e

echo "Running database migrations..."
alembic upgrade head

echo "Seeding default catalog and users if needed..."
flask --app wsgi seed-db

echo "Starting Gunicorn..."
exec gunicorn --bind 0.0.0.0:5000 --workers "${GUNICORN_WORKERS:-2}" --threads "${GUNICORN_THREADS:-2}" --access-logfile - wsgi:app
