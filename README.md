# PulseFibre

Admin platform for sharing one MTN 5G line with the tenants in a building. It covers tenants, plans, payments recorded by hand, automatic expiry, data caps, connection history, WhatsApp reminders and break-even tracking.

```
backend/    Node + Express + PostgreSQL API, background jobs, network controllers
frontend/   React + Vite + Tailwind admin dashboard (works on phone and desktop)
docs/       DEPLOYMENT.md (put it online) · MIKROTIK.md (connect the router)
```

## How it works

1. A tenant pays you by transfer or cash.
2. You open their page and choose **Record payment**. The plan starts immediately, or queues after their current plan if they're renewing early.
3. PulseFibre updates the network through a **network controller**:
   - `manual`: you only have the MTN router. You get an **Allow / Block checklist** with step-by-step instructions.
   - `mikrotik`: the app controls a MikroTik hotspot, enforcing speeds, device limits and data caps, and recording live sessions and usage.
   - `simulated`: a fake router that generates traffic, so you can try the full platform before buying hardware.
4. Background jobs expire plans on time and start queued renewals. They also poll usage and create WhatsApp reminders for plans that expire soon or run low on data.

The database is the source of truth. A reconcile job pushes the correct state to the router every 5 minutes, so a router outage never loses a payment or leaves someone connected who shouldn't be.

### Plans (grouped by category; edit or add more on the Plans page)

| Category | Plan | Price | What they get | Needs MikroTik |
|---|---|---|---|---|
| Time passes | Day Pass | ₦500 | 24h unlimited, 5 Mbps, 1 device | |
| | Unlimited | ₦10,000 | No cap / 30 days, 10 Mbps, 3 devices | |
| Monthly data | Lite | ₦3,500 | 10GB / 30 days, 5 Mbps, 2 devices | ✓ |
| | Plus | ₦6,000 | 25GB / 30 days, 10 Mbps, 2 devices | ✓ |
| Flexi bundles | Flexi 5GB | ₦2,000 | 5GB, valid 60 days | ✓ |
| | Flexi 10GB | ₦3,500 | 10GB, valid 60 days | ✓ |
| | Flexi 20GB | ₦6,000 | 20GB, valid 90 days, 3 devices | ✓ |
| Top-ups | Top-up 5GB | ₦1,500 | +5GB on any data plan or bundle, same expiry | ✓ |

Flexi bundles sell data rather than time, so hours without power never waste what a tenant paid for.

Data plans are blocked in manual mode, because the MTN router can't measure data per person.

## Run it locally

Requires Node 20+ and Docker.

```bash
docker compose up -d                 # Postgres on localhost:5433 (dev + test databases)

cd backend
cp .env.example .env                 # then set secrets; NETWORK_MODE=simulated for a demo
npm install
npm run dev                          # http://localhost:4000 (migrates + seeds on boot)

cd ../frontend
npm install
npm run dev                          # http://localhost:5173, sign in with ADMIN_EMAIL / ADMIN_PASSWORD
```

## Tests

```bash
cd backend  && npm test     # services + API routes against a real Postgres test DB
cd frontend && npm test     # components with mocked API (MSW)
npm run typecheck           # frontend
npm run lint                # both
```

## API overview (`/api/v1`, Bearer token)

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `GET /auth/me`, `POST /auth/change-password` |
| Tenants | `GET/POST /tenants`, `GET/PATCH /tenants/:id`, `POST /tenants/:id/{suspend,reactivate,archive,sync}`, `GET /tenants/:id/credentials`, `POST /tenants/:id/credentials/reset`, `POST/DELETE /tenants/:id/devices`, `GET /tenants/:id/usage`, `GET /tenants/:id/sessions` |
| Money | `POST/GET /payments`, `GET/PATCH /plans`, `GET /subscriptions`, `POST /subscriptions/:id/cancel`, `GET /finance/summary`, `PATCH /finance/settings`, `GET/PATCH /finance/business`, `GET/POST/DELETE /finance/expenses` |
| Network | `GET /network/status`, `GET /network/live`, `GET /network/sessions`, `POST /network/refresh`, `POST /network/reconcile`, `GET /network/tasks`, `POST /network/tasks/:id/complete` |
| Other | `GET /dashboard/overview`, `GET/POST /notifications`, `GET /health` (no auth) |

Errors always look like `{ "error": { "code", "message", "details?", "requestId" } }`.
