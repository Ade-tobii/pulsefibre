# PulseFibre — Engineering Context & Architectural Decisions

> Consolidated from [docs/CLAUDE_CONTEXT.md](docs/CLAUDE_CONTEXT.md) and [docs/MIKROTIK.md](docs/MIKROTIK.md), and verified against the live codebase.

---

## 1. Project Overview & Scope

- **Product**: **PulseFibre** — a building-scale shared home-internet billing, access-control, monitoring, and self-service platform for a 1-story apartment building (~5–6 initial flats, practical ceiling ~8–10 flats on a 50 Mbps line before upgrading to 100 Mbps).
- **Upstream Connectivity (Finalized)**: **MTN ODU 50 Mbps** (₦30,000/month, advertised *"Unlimited data with no FUP"*, outdoor 5G receiver + indoor unit/router). Originally evaluated MTN FibreX FTTH, which MTN's field team confirmed has no pole near the deployment address. Upgrade path above ~8–10 flats: **ODU 100 Mbps** (₦45,000/month, no FUP).
  - *Required field checks before committing*:
    1. Installer 5G signal test at mounted height (RSRP/SINR, confirm 5G lock vs 4G fallback).
    2. Evening peak speed test (**8–10pm**).
    3. Written/screenshot confirmation from MTN that "no FUP" applies to the ODU plan.
    4. Inspect the ODU PoE power adapter label (voltage & wattage, e.g. `24V 1A` vs `48V 0.5A`).
- **Hardware Baseline**:
  - **Gateway Router**: **MikroTik hAP ax²** (~12W normal draw without PoE-out/USB loads; accepts 12–28V DC barrel jack or PoE-in on `ether1`; fallback budget option: `hAP ax lite`). Requires **RouterOS 7.10+**.
  - **Backup Power**: **SKE POE-930P-LFP** (24,000mAh LiFePO4 mini DC UPS; sibling 830P-LFP is capped at **18W total shared output** across 12V and 24V PoE — ~6–10 hours for the MikroTik alone). **Power caveat**: Likely **cannot** power both the MikroTik and MTN ODU together if the ODU draws >6W or requires 48V PoE—in that case, power the ODU from a second UPS or the house inverter.
- **Brand & Legal Positioning**:
  - Customer-facing UI (`/my`, `/join`, `/terms`, `hotspot/*`) and Wi-Fi SSID (`PulseFibre`) must remain **PulseFibre**-branded only—never expose "MTN" to tenants.
  - Keep operations low-key as residential cost-sharing among neighbours within one building behind MTN's supplied router (not a public ISP or cybercafe resale).

---

## 2. Finalized Architectural Decisions

### Core Architecture & Network Abstraction

1. **PostgreSQL as Source of Truth + Desired-State Reconciliation**:
   - All domain state lives in PostgreSQL 16 (`backend/src/db/models.js`).
   - Recording a payment and creating/queueing/topping-up a subscription commit atomically inside one transaction (`backend/src/modules/payments/payments.service.js`, `backend/src/modules/subscriptions/subscriptions.service.js`), serialized per tenant via row-level `LOCK.UPDATE` on `Tenant`.
   - Core DB invariants (`backend/src/db/migrations/20261122000000-initial-schema.js`):
     - Partial unique index `subscriptions_one_active_per_tenant` guarantees at most one `active` subscription per tenant at any moment.
     - Unique index on `payments.reference` blocks double-recording (`DUPLICATE_PAYMENT`).
     - `subscriptions` snapshots plan fields (`planName`, `planKind`, `priceNaira`, `dataCapBytes`, `downMbps`, `upMbps`, `maxDevices`) at purchase time so plan edits never retroactively mutate existing subscriptions.
   - Network sync (`syncTenantAccess` in `backend/src/modules/network/network.service.js`) runs *after* DB commit. If the router is unreachable, `networkSyncError` is recorded on `Tenant` and retried every 5 minutes by the `reconcile` job—money is never lost to router downtime.

2. **Swappable Network Controller Contract (`backend/src/network/index.js`)**:
   - Controlled solely via `NETWORK_MODE=manual|mikrotik|simulated`. All three implement the identical contract (`health`, `grantAccess`, `revokeAccess`, `resetCounters`, `listActiveSessions`, `readCounters`, `applySharingPolicy`, `listSharingSuspects`):
     - `manual` (`manual.controller.js`): MTN router only (`capabilities = { metering: false, liveSessions: false, autoEnforce: false }`). Generates deduplicated/superseding `RouterTask` MAC allow/block checklists for the admin and locks plans where `requiresMetering: true`.
     - `mikrotik` (`mikrotik.controller.js` + `mikrotik.client.js`): Direct RouterOS v7 REST API control (`capabilities = { metering: true, liveSessions: true, autoEnforce: true }`). Switching from `manual` to `mikrotik` requires only env config + restart, zero code rewrite.
     - `simulated` (`simulated.controller.js`): In-memory fake router generating synthetic sessions, traffic, data-cap cutoffs, and occasional simulated sharing suspects for local development and demos.

3. **Cloud VPS Hosting + Outbound WireGuard Tunnel**:
   - Hosted on an external cloud VPS (e.g., Oracle Cloud Always Free or ~$5/month Ubuntu 24.04 VPS) with a domain such as `admin.pulsefibre.ng`—never hosted on a home PC, so remote management survives NEPA cuts and works behind MTN CGNAT.
   - Deployed via `docker-compose.prod.yml`: `db` (Postgres 16), `api` (Node), `web` (React static SPA served by Caddy with automatic HTTPS, HSTS/security headers, and `/api/*` reverse proxy), and `backup` (nightly `pg_dump -Fc` to `./backups` with 14-day local retention; must be copied off-server).
   - Because MTN uses CGNAT, the MikroTik initiates an outbound WireGuard tunnel (`10.10.10.2/24`, `persistent-keepalive=25s`) to the VPS (`10.10.10.1/24`, UDP `51820`), and the API calls `https://10.10.10.2/rest` back through the tunnel.

### Identity, Security & Portal Boundaries

- **Per-Tenant Credentials (Not MACs)**:
  - Tenants authenticate with a generated `networkUsername` (e.g., `flat-2-ada`) and an 8-character unambiguous password (`abcdefghjkmnpqrstuvwxyz23456789`, excluding `0/O/1/l/I`), encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`, 32-byte hex—**back this up safely and never change it after go-live**).
- **Strict Role Separation**:
  - Admin JWTs (`role: 'admin'`, 12h expiry, `pf_token` in localStorage) vs Tenant portal JWTs (`role: 'tenant'`, 30d expiry, `pf_tenant_token` in localStorage, carrying `pv` = 12-char SHA-256 prefix of `networkPasswordEnc` so admin password resets immediately invalidate existing portal sessions).
  - `auth` middleware (`backend/src/middlewares/index.js`) enforces `payload.role === 'admin'` on all admin routes (`401` otherwise).
  - Brute-force protection on login (`10` attempts / 15 min) + global API rate limit (`300` req / min); timing-safe credential checks (`bcryptjs` dummy hash for admins, `timingSafeEqual` for tenants).
  - Tenant portal (`/my`) is strictly read-only except accepting Terms of Use. Public endpoints (`/join`, `/terms`, `GET /api/v1/portal/plans`) expose only active sellable plans and WhatsApp join links—never bank details or tenant PII.

### Plan Catalog, Device Limits & Anti-Sharing Policy

All 8 default plans are retained across 4 categories (`time`, `monthly_data`, `bundle`, `topup`), editable and extendable via the Plans page (`backend/src/db/seed.js`, migration `20261124000000-sharing-and-terms.js`):

| Category | Plan (`code`) | Price | Allowance / Validity | Speed (Down/Up) | Max Devices | Metering / Hotspot Sharing |
|---|---|---|---|---|---|---|
| `time` | Day Pass (`day-pass`) | ₦500 | Unmetered / 24h | 5 / 2 Mbps | **1** | Manual OK · Sharing **blocked** |
| `time` | Unlimited (`unlimited`) | ₦10,000 | Unmetered / 30 days | 10 / 3 Mbps | **2** | Manual OK · Sharing **blocked** |
| `monthly_data` | Lite (`lite-10gb`) | ₦3,500 | 10 GB / 30 days | 5 / 2 Mbps | **5** | Requires MikroTik · Sharing **allowed** |
| `monthly_data` | Plus (`plus-25gb`) | ₦6,000 | 25 GB / 30 days | 10 / 3 Mbps | **5** | Requires MikroTik · Sharing **allowed** |
| `bundle` | Flexi 5GB (`flexi-5gb`) | ₦2,000 | 5 GB / 60 days | 10 / 3 Mbps | **5** | Requires MikroTik · Sharing **allowed** |
| `bundle` | Flexi 10GB (`flexi-10gb`) | ₦3,500 | 10 GB / 60 days | 10 / 3 Mbps | **5** | Requires MikroTik · Sharing **allowed** |
| `bundle` | Flexi 20GB (`flexi-20gb`) | ₦6,000 | 20 GB / 90 days | 10 / 3 Mbps | **5** | Requires MikroTik · Sharing **allowed** |
| `topup` | Top-up 5GB (`topup-5gb`) | ₦1,500 | +5 GB (keeps expiry) | — | — | Requires MikroTik (active/unexpired data plan) |

- **Flexi Bundles Rationale**: Sell data rather than time (60–90 day validity) so NEPA power cuts never waste what light users paid for.
- **Hard Data Cutoff**: Access stops completely at 100% cap (no slow post-cap trickle) to encourage top-ups and upgrades to Unlimited.
- **Hotspot-Sharing Policy & Anomaly Flagging**:
  - Applies **only** to unmetered time passes (`dataCapBytes == null`). Metered users may share freely up to 5 devices because all usage counts against their own quota.
  - Default `sharingMode` is `'watch'` (flags `sharingFlaggedAt` + creates daily deduped `sharing_detected` alert with WhatsApp warning). Switchable to `'block'` via Overview → Network card after a 1–2 week watch period.
  - `high_usage` notification (`notifications.service.js`) flags active time-pass users exceeding `2×` the building's 7-day average AND `> 15 GB` (once ≥3 tenants have usage).

### Manual Payment Flow, Economics & Notifications (MVP)

- Tenants view bank transfer instructions (`business.paymentInstructions`) in `/my`, pay via their bank app, tap prefilled WhatsApp Buy buttons (`business.ownerWhatsapp`), and send their transfer receipt.
- Admin verifies the bank alert and records payment (`POST /api/v1/payments`), triggering a one-tap WhatsApp receipt. Early renewals (`startMode: 'after_current'`) queue as `scheduled` after the latest active/scheduled `endsAt`.
- **Break-Even & Cost Baseline (`backend/src/modules/finance/finance.service.js`)**: Default monthly cost is ₦30,000 line + ₦2,000 misc = ₦32,000/month, plus `expenses` (`setup`, `monthly`, `other`); break-even projection uses the 3-month rolling average monthly profit. With 5–6 tenants, ≥3–4 Unlimited users are needed for healthy payback.
- **Deduplicated Notifications (`dedupeKey` unique)**: `payment_recorded`, `expiring_soon` (default 24h, skips if already renewed), `expired`, `data_low` (default 80%, re-arms on top-up via cap in key), `data_exhausted`, `sharing_detected` (1/tenant/day), and `high_usage`.

### Terms of Use Single-Source Sync

- Authoritative source: `frontend/src/features/portal/terms.json`.
- Captive-portal HTML generated via `node hotspot/build-terms.mjs` → `hotspot/terms.html` (never edit `hotspot/terms.html` by hand).
- `TERMS_VERSION` (currently `'2026-11-24'`) **must stay identical across 4 places** (enforced by `backend/src/modules/portal/portal.test.js`):
  1. `frontend/src/features/portal/terms.json` (`version`)
  2. `backend/src/modules/portal/portal.service.js` (`TERMS_VERSION`)
  3. `hotspot/login.html` (`var TERMS_VERSION = '...'`)
  4. `hotspot/terms.html` (regenerated via `build-terms.mjs`)
- Bumping `TERMS_VERSION` requires every tenant to re-accept in `/my` and on each device's Wi-Fi sign-in.

### Software Stack, Background Jobs & Conventions

- **Backend (`backend/`)**: Node 20+ ESM, Express 5 (`validate` middleware redefines `req.query` via `Object.defineProperty`), Joi validation (startup env schema relaxes TLD check on `ADMIN_EMAIL` to allow `.local`), Sequelize 6 + Umzug (migrations + idempotent seed auto-run on boot), PostgreSQL 16 (host port `5433` locally for `pulsefibre` and `pulsefibre_test`), Undici, Pino, bcryptjs, JWT HS256, Vitest + Supertest, ESLint.
  - Envelopes: `{ data, meta? }` and `{ error: { code, message, details?, requestId } }` via `AppError` + centralized `errorHandler`.
  - Postgres enum migrations: `ALTER TYPE ... ADD VALUE` must run outside a transaction before transactional column/data changes (`20261124000000-sharing-and-terms.js`).
  - Scheduler (`backend/src/jobs/scheduler.js`) uses in-flight guards + transaction-scoped Postgres advisory locks (`pg_try_advisory_xact_lock`, namespace `734_100`):
    - `lifecycle` (1m): expire ended plans, promote queued renewals, sync affected tenants
    - `sessions` (1m, `liveSessions`): sync active sessions + auto-discover device MACs
    - `usage` (2m, `metering`): poll router counters, compute deltas (handling reboots/resets), enforce caps
    - `sharing` (2m, `liveSessions`): enforce `sharingMode` raw rules + create daily deduped sharing alerts
    - `reconcile` (5m): re-sync non-archived tenants (or sync-error tenants in manual mode)
    - `reminders` (15m): expiring-soon, data-low, `high_usage`
    - `retention` (24h): delete `usage_samples` and ended `network_sessions` older than 400 days
- **Frontend (`frontend/`)**: React 19, Vite 8, TypeScript strict (`@/` → `src/`), Tailwind CSS v4 (`@tailwindcss/vite`) using semantic CSS custom properties in `src/styles/globals.css` (OS/manual `data-theme` light & dark, no `dark:` classes), validated colorblind-safe chart tokens (single-axis charts, hover tooltips + accessible table view), React Router 7 (lazy routes), TanStack React Query v5, React Hook Form + Zod v4, single HTTP client (`src/lib/api-client.ts`), Vitest + Testing Library + MSW, Oxlint. Mobile-first admin UX.
- **Planned Power-Outage / SLA Architecture (Agreed Design, Not Yet Coded)**:
  - Detect mains loss via a cheap Wi-Fi smart plug on non-UPS wall power monitored by MikroTik **Netwatch** + a calibrated UPS runtime estimate.
  - Warn at 3 milestones (power off / ~30m battery left / power restored) via SMS (Termii / Africa's Talking) + portal banner + WhatsApp broadcast text.
  - Promise **communication, not uptime** in SLA (Terms Section 9), paired with automatic **outage credit** extending active time passes (`Unlimited`, `Day Pass`) for outages >2 hours.

---

## 3. MikroTik RouterOS Constraints

1. **Minimum Firmware**: **RouterOS 7.10+** required (REST API + `YYYY-MM-DD` ISO date output assumed by the `pf-expire` backup script). Run `/system package update install` on setup.
2. **UTC Clock + NTP Required**: Router clock must be pinned to `UTC` (`time-zone-autodetect=no time-zone-name=UTC`) with NTP enabled (`time.cloudflare.com,pool.ntp.org`) so `pf-expire` accurately compares `exp=<ISO-UTC>` comments.
3. **REST API Transport, Verbs & Type Quirks (`backend/src/network/mikrotik.client.js`)**:
   - Served over `www-ssl` (`https://10.10.10.2/rest`) bound strictly to `10.10.10.0/24`; `api`, `api-ssl`, `telnet`, `ftp` disabled.
   - Dedicated user `pulsefibre-api` locked to `address=10.10.10.1/32` in group `pf-api` (`read,write,api,rest-api,test,!ftp,!ssh,!telnet,!winbox,!web,!policy,!sensitive,!reboot,!password,!sniff,!romon`).
   - Uses self-signed CA/cert (`pf-ca`, `pf-www` CN `10.10.10.2`), requiring `MIKROTIK_TLS_INSECURE=true` (safe only inside WireGuard).
   - Verb mapping: `GET`=print, `PUT`=add, `PATCH`=set, `DELETE`=remove, `POST`=command (`/ip/hotspot/user/reset-counters`).
   - **String-typed payloads & boolean asymmetry**: All fields are sent as strings; RouterOS returns booleans as `'true'`/`'false'` on `GET` while expecting `'yes'`/`'no'` on `PUT`/`PATCH`.
4. **Direction & Rate-Limit Inversion (`backend/src/network/mikrotik.controller.js`)**:
   - Traffic counters are router-side: `bytes-out` = tenant **download**, `bytes-in` = tenant **upload**.
   - Hotspot profile `rate-limit` is client-view `rx/tx` = **`upload/download`** (e.g., `3M/10M` = 3 Mbps up / 10 Mbps down).
5. **Comment-Based Ownership Scoping**:
   - Managed hotspot users carry `comment="pf:tenant=<id>;sub=<id>;exp=<ISO>"`. Both `readCounters()` and `pf-expire` filter strictly on the `pf:` prefix so non-PulseFibre users/bypassed owner devices are untouched.
   - Managed `/ip/firewall/raw` rules are matched idempotently by comment (`pf:sharing-watch-63`, `pf:sharing-block-63`, `pf:sharing-watch-127`, `pf:sharing-block-127`).
6. **Profile Naming & Address-List Binding**:
   - Profile format: `pf-<down>m-<up>m-<maxDevices>d[-u]`. Unmetered (`-u`) profiles set `address-list=pf-unmetered`; metered profiles set `address-list=""`.
7. **Autonomous Offline Enforcement**:
   - **Data caps**: `limit-bytes-total` (`"0"` = unlimited) is enforced directly by RouterOS even when the VPS is unreachable.
   - **Expiry backup**: The `pf-expire` RouterOS script runs every 5 minutes via `/system scheduler`, disabling active `pf:` users whose `exp=` timestamp has passed and kicking their `/ip/hotspot/active` sessions.
8. **Usage Counter Verification (Mandatory Week-1 Hardware Check)**:
   - `readCounters()` sums stored `/ip/hotspot/user` counters plus open `/ip/hotspot/active` session bytes, assuming RouterOS flushes session bytes to the user record on session close. **Verify on real hardware in Week 1** against `/ip hotspot user print stats`; if usage is doubled, adjust `readCounters` in `backend/src/network/mikrotik.controller.js`.
   - New metered subscriptions call `/ip/hotspot/user/reset-counters` once (`counterResetAt` guard); `pollUsage` handles counter rollbacks after router reboots.
9. **Open Wi-Fi, Dual Isolation & Captive Portal (`hotspot/`)**:
   - Open SSID `PulseFibre` (`security.authentication-types=""`; optional `owe` Enhanced Open only after testing older phones).
   - **Dual client isolation** mandatory: `datapath.client-isolation=yes` on `wifi1`/`wifi2` **and** `horizon=1` on bridge ports (`bridge-pf`, `10.5.50.1/24`, DHCP `10.5.50.10-10.5.50.250`, 1h lease).
   - Hotspot profile `pf-profile`: `hotspot-address=10.5.50.1`, `dns-name=login.pulsefibre.net`, `login-by=http-chap,http-pap,cookie`, `http-cookie-lifetime=3d`.
   - Captive-portal files (`login.html`, `terms.html`, `alogin.html`, `status.html`, `logout.html`) must remain **100% self-contained/inline** (no external CSS/JS/fonts) because unauthenticated clients have no internet. Preserve the router's `/md5.js` for `http-chap` auth.
   - Update `PORTAL`, `OWNER_WHATSAPP` (`hotspot/login.html`), and `PORTAL_URL` (`hotspot/status.html`) before uploading via WinBox → Files → `hotspot/`.
   - Required walled-garden hosts: `admin.pulsefibre.ng`, `wa.me`, `*.whatsapp.com`.
10. **Firewall & Commissioning Hygiene**:
    - WAN on `ether1` (DHCP client + srcnat masquerade); WireGuard `wg-pf` (`listen-port=13231`, `persistent-keepalive=25s`).
    - Input chain allows established/related, WireGuard UDP `13231`, VPS `10.10.10.1` via `wg-pf`, tenant DNS/DHCP (`udp/53,67`, `tcp/53`), hotspot (`tcp/64872-64875`), and temporary `ether2` admin access (**must be removed after commissioning**); all other non-`wg-pf` input traffic is dropped.
11. **TTL Sharing Detection Limits**:
    - Unavailable in `manual` mode; relies on `/ip/firewall/raw` prerouting `ttl=equal:63` / `ttl=equal:127` matching `src-address-list=pf-unmetered` (`pf-sharing` timeout `1h`).
    - False positives possible on Wi-Fi extenders/repeaters (hence start in `watch` mode); bypassable by rooted Android devices spoofing TTL (partially mitigated by `high_usage` alerts).
12. **Peak-Hour Queues & UPS Telemetry**:
    - PCQ queue trees are not yet configured; add if evening peak congestion appears on the 50 Mbps uplink.
    - SKE mini DC UPS has no data port and outputs steady 12V until abrupt cutoff; battery estimation requires a non-UPS smart plug + RouterOS Netwatch.

---

## 4. Rejected & Deferred Approaches

| Approach | Status | Rationale |
|---|---|---|
| **FreeRADIUS + PostgreSQL** | Rejected (MVP) | Unnecessary operational complexity for one building; direct RouterOS v7 REST API is simpler while preserving autonomous offline cap/expiry enforcement. |
| **MTN FibreX (FTTH)** | Rejected (Unavailable) | No MTN fibre pole near the deployment address; superseded by MTN ODU 50 Mbps. |
| **MTN 5G Gold (₦40k) / Silver (150GB)** | Rejected | Gold throttles to 5 Mbps after 400 GB; Silver caps at 150 GB + 2 GB/day. 6 flats (400–800 GB/mo) would exhaust both mid-month. |
| **MTN Router Alone (Permanent)** | Rejected | Kept only as temporary `manual` fallback; lacks per-user metering, speed caps, captive portal, TTL detection, and remote API behind CGNAT. |
| **OpenWrt / GL.iNet Router** | Rejected | Weaker programmatic API and hotspot management ergonomics compared to MikroTik RouterOS. |
| **MAC-Address Primary Identity** | Rejected | Modern phones randomize Wi-Fi MACs per network (used only as temporary allow-list in `manual` mode). |
| **Cybercafe Resale / Public ISP / Premature Multi-Tenant SaaS** | Rejected / Deferred | Cybercafe traffic saturates 50 Mbps and triggers MTN resale + NCC ISP licence (₦500k/5yr) exposure; build robustly for one building first. |
| **Self-Hosting on a Home PC** | Rejected | Goes offline during NEPA cuts and unreachable behind MTN CGNAT. |
| **5V USB Phone Power Bank** | Rejected | Routers require 12V DC or 24V/48V PoE via a mini DC UPS. |
| **Unverified Single-UPS Powering of Both MikroTik + ODU** | Rejected (Unverified) | Likely exceeds SKE 930P's ~18W shared limit or 48V PoE requirement; check ODU adapter label and use a second UPS/inverter if needed. |
| **Deleting `Lite` & `Plus` When Adding Flexi** | Rejected | Keep all 8 plans categorized cleanly so tenants choose freely. |
| **Unlimited with 3+ Devices / Sharing Allowed** | Rejected | Unlimited is capped at **2 devices** with TTL anti-sharing; metered/Flexi plans allow **5 devices** with sharing permitted. |
| **Soft Throttling After Data Exhaustion** | Rejected | Hard cutoff drives top-ups and upgrades to Unlimited. |
| **Direct UPS Battery Telemetry** | Rejected (Impossible) | SKE UPS has no data port; replaced by smart-plug + RouterOS Netwatch + calibrated runtime estimate. |
| **Meta WhatsApp Business API & Paystack/Flutterwave Virtual Accounts** | Deferred (Post-MVP) | Meta template overhead and CAC registration + gateway fees aren't justified for 5–6 flats yet; use manual transfers + `wa.me` links now, and SMS (Termii / Africa's Talking) for outage alerts. |
| **NestJS/FastAPI Rewrites, Dual-Axis Charts, Raw Hex Colors** | Rejected | Keep Express 5 + Sequelize + React 19 + Tailwind v4 CSS tokens + validated dataviz conventions. |

---

## 5. Codebase Quick Reference & Hygiene Notes

```text
backend/    Node 20 + Express 5 + Sequelize + Postgres 16 API, 7 background jobs, 3 network controllers
frontend/   React 19 + Vite 8 + Tailwind v4 + React Query admin dashboard & /my /join /terms portal
hotspot/    Inline RouterOS captive portal HTML + build-terms.mjs + preview.mjs
docs/       CLAUDE_CONTEXT.md · DEPLOYMENT.md · MIKROTIK.md
infra/      postgres-init/01-test-db.sql (creates pulsefibre + pulsefibre_test)
```

- **Local dev & checks**:
  - `docker compose up -d` (Postgres on `localhost:5433`)
  - `cd backend && npm run dev` (`http://localhost:4000`, auto-migrates & seeds) | `npm test` | `npm run lint`
  - `cd frontend && npm run dev` (`http://localhost:5173`) | `npm test` | `npm run typecheck` | `npm run lint` | `npm run build`
  - `node hotspot/build-terms.mjs` (regenerate `hotspot/terms.html` after editing `terms.json`) | `node hotspot/preview.mjs`
- **Workspace hygiene notes**:
  - **Git is not initialized yet** in the root directory (`git init` required before VPS `git clone` deployment).
  - `README.md` plan table still shows pre-update device limits (`Unlimited: 3`, `Lite/Plus: 2`, `Flexi 20GB: 3`) rather than finalized limits in `backend/src/db/seed.js` and `20261124000000-sharing-and-terms.js` (`Unlimited: 2`, all metered/Flexi: `5`), and does not yet document `/my`, `/join`, `/terms`, `hotspot/`, or sharing detection.

---

## 6. Next Implementation Steps

### Phase A — Hardware, ISP & Go-Live Operations
1. **Field & Hardware Prerequisite (User)**: Confirm MTN ODU 50 Mbps 5G signal (RSRP/SINR, 5G lock, 8–10pm peak speed test), written "no FUP" confirmation, and inspect the ODU PoE adapter rating (voltage/wattage) to decide 1 vs 2 UPS/inverter; acquire MikroTik hAP ax² and SKE POE-930P-LFP.
2. **Git Setup & Cloud VPS Launch (`docs/DEPLOYMENT.md`)**: Initialize Git and push to a private repo; provision Ubuntu 24.04 VPS + domain; start `docker-compose.prod.yml` (`NETWORK_MODE=manual` until MikroTik arrives); back up `ENCRYPTION_KEY`; configure real bank details & WhatsApp number on **Money**; point UptimeRobot at `/api/v1/health` and set up off-server backup copies.
3. **MikroTik Commissioning & Mode Switch (`docs/MIKROTIK.md`)**: Apply RouterOS script, WireGuard tunnel, firewall (remove temporary `ether2` rule post-setup), open isolated Wi-Fi, walled garden, and `pf-expire` script; set `PORTAL`, `OWNER_WHATSAPP`, and `PORTAL_URL` in `hotspot/` and upload (keeping `md5.js`); switch `NETWORK_MODE=mikrotik`; in Week 1 verify `readCounters()` against `/ip hotspot user print stats`, speed caps, and real UPS runtime.

### Phase B — Next Software Features (Prioritized)
4. **Power-Outage Detection, Battery Warnings, Outage Credit & SLA Section 9**: Add `outages` table, authenticated Netwatch webhook (triggered by non-UPS Wi-Fi smart plug) + manual outage log fallback, calibrated UPS runtime setting, 3-stage alerts (power out / ~30m left / power restored via portal banner, WhatsApp copy-paste, and optional Termii/Africa's Talking SMS), automatic time-pass extension for outages >2h (re-syncing MikroTik `exp=`), and SLA Section 9 in `terms.json` (bumping `TERMS_VERSION` across all 4 synced files).
5. **Structured Bank Payment Details Card**: Split `paymentInstructions` into Bank Name / Account Number / Account Name fields with a one-tap "Copy account number" button in `/my` (keeping formatted string for WhatsApp reminders).
6. **Guest / Visitor Vouchers (MikroTik mode)**: Batch-generated one-time Day Pass codes (`PF-XXXX`) redeemable directly on `hotspot/login.html` without creating tenant accounts.
7. **Post-MVP Scaling & Housekeeping**: Automated payments via Paystack/Flutterwave dedicated virtual accounts (once CAC + scale justify fees), RouterOS PCQ queue tree if evening peak sharing slows down, and updating `README.md` to reflect finalized device limits and tenant portal features.
