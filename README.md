# Saree Billing & Inventory Management System

A retail shop billing and category/material-level inventory management system built with React, Flask, PostgreSQL, Docker, Jenkins, Minikube (Kubernetes), Prometheus, and Grafana.

---

## Key Features

- **Fast Counter Billing (POS):** Walk-in or customer phone lookup, category tabs (`Saree`, `Fabric`, `Other`), material chips (`Cotton`, `Semi-cotton`, `Silk`, `Soft silk`, `Jute`, `Polyester`, etc.), and configurable usage/tag options (`Regular wear`, `Party wear`, etc.).
- **Fabric & Piece Calculations:** Supports `piece`, `metre`, and `cm` (`cm / 100 * rate_per_metre`), with automatic estimated amount and manual selling-price override.
- **Discounts, Configurable GST & Print Bills:** Flat/percent discounts, per-bill GST toggle (`inclusive`/`exclusive`, default `5%`), A4 & 80mm thermal print layouts, and sequential bill numbers (`SB-000001`).
- **Atomic Inventory & Audit Trail:** Category/material-level stock (no individual saree tracking), atomic stock deduction on bill save, atomic reversal on bill void, manual stock additions/adjustments, low-stock warnings, and movement history.
- **Reports & Settings:** Daily, monthly, and inventory reports (total revenue, bill count, discount & GST summaries, low-stock items), bilingual UI (**English / Tamil**), and owner-configurable categories, materials, options, shop GST settings, and staff/owner users.
- **Integer Paise Precision:** All monetary values are stored in integer paise (`BIGINT`) and rendered as `₹` in the UI.

---

## Architecture & Project Structure

```text
aws-devops-pipeline/
├── backend/                     # Python 3.12 + Flask REST API + SQLAlchemy + Alembic
│   ├── app/
│   │   ├── api/                 # Blueprints: auth, catalog, sales, customers, inventory, reports, settings, health
│   │   ├── models/              # User, ShopSettings, Customer, Category, Material, ItemOption, Inventory, Sale, SaleItem, StockMovement
│   │   ├── schemas/             # Pydantic v2 request validation
│   │   ├── services/            # auth (Argon2id + JWT), billing, inventory, reports, errors
│   │   ├── metrics.py           # Prometheus HTTP & business counters/histograms
│   │   └── seed.py              # Idempotent seed data (categories, materials, options, default users)
│   ├── migrations/              # Alembic migrations (0001_initial_schema)
│   ├── tests/                   # Pytest unit & integration tests (15 tests)
│   ├── Dockerfile
│   └── entrypoint.sh            # Runs alembic upgrade head -> flask seed-db -> gunicorn
├── frontend/                    # React 18 + Vite + Tailwind CSS + Nginx
│   ├── src/
│   │   ├── api/                 # API client with auto JWT refresh
│   │   ├── context/             # Auth + EN/TA language state
│   │   ├── pages/               # Login, NewSale, Invoice, Bills, Customers, Stock, Reports, Settings
│   │   └── utils/money.js       # INR/paise formatting & bill preview math
│   ├── Dockerfile               # Multi-stage Node 20 -> Nginx 1.27
│   └── nginx.conf               # SPA routing + /api proxy
├── deploy/
│   ├── k8s/                     # Minikube manifests (namespace: saree-billing)
│   │   ├── namespace.yaml, configmap.yaml, secret.yaml.example
│   │   ├── postgres-pvc.yaml, postgres.yaml, backup-cronjob.yaml
│   │   ├── backend.yaml, frontend.yaml
│   │   ├── prometheus.yaml, grafana.yaml
│   ├── monitoring/              # Prometheus config, alert rules & Grafana dashboards
│   │   ├── prometheus.yml, alerts.yml
│   │   └── grafana/             # datasources.yaml, dashboards.yaml, dashboards/*.json
│   └── scripts/
│       ├── deploy-minikube.sh   # Local image build + minikube image load + kubectl apply
│       └── smoke-test.sh        # Health, auth login, catalog & SPA verification
├── docker-compose.yml           # Local Postgres + Flask API + Nginx Web stack
├── Jenkinsfile                  # Primary CI/CD pipeline (local Docker + Minikube + Monitoring)
└── .github/workflows/ci.yml     # Source-only lint & unit tests
```

---

## Default Credentials (Seeded)

| Component | Username | Password | Notes |
|---|---|---|---|
| **App — Owner** | `owner` | `owner123` | Full access (billing, stock, reports, settings) |
| **App — Staff** | `staff` | `staff123` | Billing & customer lookup |
| **Grafana** | `admin` | `admin123` | Port `30091` on Minikube |

> Change default passwords in production / Shop Settings before exposing beyond localhost.

---

## Prerequisites

- **OS:** Windows with **WSL Ubuntu** (Docker, `kubectl`, `minikube`, Jenkins installed in WSL)
- **Local development tools (if running outside Docker):**
  - Python `3.11+`
  - Node.js `20+` & `npm`
  - PostgreSQL `16` (or SQLite in-memory for tests)

---

## Running the Project

### Option 1: Docker Compose (Quickest Local Run)

From WSL Ubuntu inside the project root:

```bash
cd /mnt/d/Textile/aws-devops-pipeline
docker compose up -d --build
```

Verify the stack:

```bash
bash deploy/scripts/smoke-test.sh http://127.0.0.1:8088
```

Access:
- **Web App:** `http://127.0.0.1:8088`
- **Backend API:** `http://127.0.0.1:5050/health`

Stop when done:

```bash
docker compose down          # keeps PostgreSQL volume (saree_billing_pgdata)
# docker compose down -v     # removes volume as well
```

---

### Option 2: Minikube (Kubernetes + Prometheus + Grafana)

Everything builds locally and loads directly into Minikube (no cloud or external registries):

```bash
cd /mnt/d/Textile/aws-devops-pipeline
minikube start
bash deploy/scripts/deploy-minikube.sh local
```

Deploy monitoring (Prometheus & Grafana):

```bash
docker pull prom/prometheus:latest || true
docker pull grafana/grafana:latest || true
minikube image load prom/prometheus:latest
minikube image load grafana/grafana:latest

kubectl apply -f deploy/k8s/prometheus.yaml
kubectl apply -f deploy/k8s/grafana.yaml

kubectl rollout status deployment/prometheus -n saree-billing --timeout=180s
kubectl rollout status deployment/grafana -n saree-billing --timeout=180s
```

Verify the Minikube deployment:

```bash
MK_IP=$(minikube ip)
bash deploy/scripts/smoke-test.sh "http://${MK_IP}:30090"
curl -fsS "http://${MK_IP}:30092/-/healthy"
curl -fsS "http://${MK_IP}:30091/api/health"
```

Service URLs (NodePorts on `$(minikube ip)`):

| Service | NodePort | URL |
|---|---|---|
| **Web App (Nginx + React)** | `30090` | `http://<MINIKUBE_IP>:30090` |
| **Grafana** | `30091` | `http://<MINIKUBE_IP>:30091` |
| **Prometheus** | `30092` | `http://<MINIKUBE_IP>:30092` |

> **WSL2 Note:** Keep an Ubuntu WSL terminal open while using Minikube — Windows WSL2 automatically suspends background containers shortly after the last WSL session exits.

---

### Option 3: Local Dev Mode (Without Docker)

Requires a running PostgreSQL 16 instance on `localhost:5432` with database `saree_billing` (user `saree_user` / password `saree_pass`), or a custom `DATABASE_URL`.

**Backend (Bash / WSL):**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL="postgresql+psycopg://saree_user:saree_pass@localhost:5432/saree_billing"
alembic upgrade head
flask --app wsgi seed-db
flask --app wsgi run --port 5000 --debug
```

**Backend (Windows PowerShell):**

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
$env:DATABASE_URL="postgresql+psycopg://saree_user:saree_pass@localhost:5432/saree_billing"
alembic upgrade head
flask --app wsgi seed-db
flask --app wsgi run --port 5000 --debug
```

**Frontend:**

```bash
cd frontend
npm install
npm run dev                      # Proxies /api to http://127.0.0.1:5000
```

---

## Running Tests & Linters

**Backend (Python / Flask):**

```bash
cd backend
ruff check app tests
pytest -v --cov=app
```

**Frontend (React / Vitest):**

```bash
cd frontend
npm ci
npm run lint
npm test
npm run build
```

---

## Monitoring (Prometheus & Grafana)

- **API Metrics Endpoint:** `GET /metrics` on the Flask API (`http_requests_total`, `http_request_duration_seconds`, `bills_created_total`, `bills_voided_total`, `revenue_paise_total`, `discount_paise_total`, `gst_paise_total`, `billing_errors_total`, `stock_deductions_total`).
- **Prometheus Alerts ([`alerts.yml`](deploy/monitoring/alerts.yml)):** `SareeApiBillingDown`, `SareeApiHighErrorRate`, `SareeApiHighLatency`, `SareeApiBillingErrors`, `SareeBackupJobFailed`, `SareePostgresDown`.
- **Provisioned Grafana Dashboards ([`deploy/monitoring/grafana/dashboards/`](deploy/monitoring/grafana/dashboards/)):**
  - `Saree Billing — API Dashboard` (`saree-api`)
  - `Saree Billing — Business Dashboard` (`saree-business`)
  - `Saree Billing — PostgreSQL Dashboard` (`saree-postgres`, requires a `pg_exporter` sidecar)

---

## CI/CD Pipeline

- **Primary (`Jenkinsfile`):** Runs 7 stages locally in WSL — Checkout, Backend Lint & Tests, Frontend Lint/Tests/Build, Build Local Docker Images, Compose Smoke Test, Deploy to Minikube, and Deploy Monitoring (Prometheus + Grafana).
- **Secondary (`.github/workflows/ci.yml`):** Runs `ruff`, `pytest`, `eslint`, `vitest`, and Vite production build on GitHub push/PR.

Start Jenkins in WSL if needed:

```bash
sudo systemctl start jenkins
```

---

## Preserved Legacy Resources

All new Kubernetes resources live exclusively inside the `saree-billing` namespace. Existing resources left untouched:
- `default/heal-lab` deployment
- `devops-demo/flask-api` deployment
- Legacy root `k8s/` manifests and `deploy.sh`
- Existing Git history and backup tag/branch (`pre-textile-migration-2026-11-26` / `backup/pre-textile-migration-2026-11-26`)
