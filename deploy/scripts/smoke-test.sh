#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-}"
# If no URL passed, auto-detect from minikube ip + web NodePort (30090)
if [ -z "$BASE_URL" ]; then
  MK_IP=$(minikube ip 2>/dev/null || true)
  if [ -n "$MK_IP" ]; then
    BASE_URL="http://${MK_IP}:30090"
  fi
fi
BASE_URL="${BASE_URL:-http://127.0.0.1:8088}"

echo "Waiting for $BASE_URL/health..."
for i in $(seq 1 30); do
  if curl -fsS "$BASE_URL/health" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "Health check:"
curl -fsS "$BASE_URL/health"
echo ""

echo "Testing login & catalog against PostgreSQL..."
TOKEN=$(curl -fsS -X POST "$BASE_URL/api/v1/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username":"owner","password":"owner123"}' \
  | python3 -c "import sys, json; print(json.load(sys.stdin)['access_token'])")

curl -fsS "$BASE_URL/api/v1/catalog" \
  -H "Authorization: Bearer $TOKEN" \
  | python3 -c "import sys, json; d=json.load(sys.stdin); assert len(d['categories']) >= 3 and len(d['materials']) >= 6; print('Catalog OK:', len(d['categories']), 'categories,', len(d['materials']), 'materials')"

echo "Testing Nginx frontend SPA..."
curl -fsS "$BASE_URL/" | grep -q "Saree Billing"
echo "Frontend SPA OK"
