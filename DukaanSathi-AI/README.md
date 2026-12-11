# DukaanSathi AI — Smart Business Management & Price Intelligence Platform

**Your Smart Partner in Growing Your Business.**

DukaanSathi AI is a full-stack retail, kirana, and small-business management platform built with **React + Vite + Tailwind CSS** (Vercel-ready) and **Python + FastAPI + SQLAlchemy + PostgreSQL/SQLite** (Render-ready).

## Implemented Modules

1. **Overview Dashboard (`/`)** — Total Revenue, Gross Profit, Total Expenses, Inventory Value, Low Inventory Alerts, High/Low Demand, Expiring Products, Overdue Invoices, Highest Purchasing Customer, Best-Selling Product, and 6 interactive Recharts charts.
2. **Inventory Management (`/inventory`)** — Product CRUD, stock movements, negative-stock guard, CSV import/export, velocity-based Smart Restocking, **High Demand – Low Stock** red alerts with resolution, and **Low Demand Products** discontinuation.
3. **Sales Management (`/sales`)** — Multi-item sales register with automatic stock reduction, COGS/gross profit, sale cancellation with stock reversal, **Highest Purchasing Customer** rankings, and **Best-Selling Products & Trends**.
4. **Expenses (`/expenses`)** — Operating expense tracking with predefined & custom categories, unpaid bills, and COGS double-count prevention.
5. **Cash Flow (`/cash-flow`)** — Gross profit vs. operating profit breakdown, daily/weekly/monthly cash flow charts, and 14-day cash-flow estimates.
6. **Invoices & Payments (`/invoices`)** — Customer directory, invoice generation, partial/full payments (with overpayment prevention), **ReportLab PDF** downloads, scheduled due-date reminders, and copyable follow-up messages with history.
7. **Price Comparison (`/price-comparison`)** — Product search bar, City/Area/PIN filtering, competitor store management, unit-price normalization, outdated warnings, and margin-safe pricing guidance.
8. **Expiry Monitor (`/expiry-monitor`)** — Multi-batch tracking, Red/Orange/Yellow/Green expiry categories (Expired, <=3d, <=7d, <=30d, Safe), FEFO rotation queue, velocity-based expiry risk, and alert resolution.
9. **Product Assistant (`/product-assistant` & floating widget)** — Restricted shop-only chatbot answering product, stock, sales, and demand queries from the live database while politely rejecting unrelated chat.
10. **Reports (`/reports`)** — Date-filtered KPIs, interactive charts, and 7 downloadable CSV reports.
11. **Settings (`/settings`)** — Owner profile, shop profile, business thresholds, and password updates.

## Deployment Guide (Vercel + Render + Hosted PostgreSQL)

### 1. Hosted PostgreSQL & Backend on Render

You can deploy directly using the included `render.yaml` Blueprint or configure a Render Web Service manually:

- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/health`

Set the following **Render Environment Variables** (see `backend/.env.example`):

| Variable | Example / Description |
|---|---|
| `ENVIRONMENT` | `production` |
| `SECRET_KEY` | Long random secret string for JWT signing |
| `DATABASE_URL` | Hosted PostgreSQL connection string (`postgresql://...`) |
| `FRONTEND_ORIGINS` | Your deployed Vercel URL, e.g. `https://dukaansathi-ai.vercel.app` |
| `FRONTEND_ORIGIN_REGEX` | Optional regex for preview URLs, e.g. `https://.*\.vercel\.app` |
| `SEED_DEMO_DATA` | `true` for demo deployment, or `false` and run seeding manually |
| `ENABLE_SCHEDULER` | `true` (runs background expiry, low-stock & invoice reminder checks) |
| `REMINDER_INTERVAL_MINUTES` | `60` |

#### Database Migrations & Demo Seeding on PostgreSQL

```bash
cd backend
alembic upgrade head
python -m app.services.seed
```

*(Note: The FastAPI startup `lifespan` also runs `Base.metadata.create_all` automatically if tables do not yet exist.)*

### 2. Frontend on Vercel

Deploy the `frontend` directory on Vercel (configured via `frontend/vercel.json`):

- **Root Directory:** `frontend`
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Routing:** `frontend/vercel.json` includes a rewrite rule (`/(.*) -> /index.html`) so refreshing any React Router route never returns 404.

Set the **Vercel Environment Variable** (see `frontend/.env.example`):

| Variable | Value |
|---|---|
| `VITE_API_URL` | Your Render backend URL, e.g. `https://dukaansathi-api.onrender.com` (no trailing slash) |

---

## Local Development (Windows PowerShell)

### Backend
```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
# Edit .env and set DATABASE_URL=sqlite:///./dukaansathi.db for local SQLite
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

### Frontend
```powershell
cd frontend
Copy-Item .env.example .env
# Edit .env and set VITE_API_URL=http://127.0.0.1:8000
npm install
npm run dev
```

## Demo Login Credentials (Sample Data)

- **Email:** `demo@dukaansathi.ai`
- **Password:** `Demo@123`
- **Shop:** Sharma General Store (Demo)

> All seeded items, sales, invoices, batches, and competitor observations are clearly labelled as **DEMO DATA** for demonstration purposes only.

## Running Backend Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
