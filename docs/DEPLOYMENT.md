# Putting PulseFibre online

The dashboard has to be reachable from anywhere, because you're often away from home. It should run on a small cloud server (VPS), **not** a computer in the house. That way it keeps working through NEPA outages at home, and the MikroTik can connect to it later.

## What you need

| Item | Notes |
|---|---|
| A VPS | 1 vCPU / 1 GB RAM is plenty. **Oracle Cloud "Always Free"** (₦0) or any ~$5/month provider. Ubuntu 24.04. |
| A domain or subdomain | e.g. `admin.pulsefibre.ng`, pointing (A record) to the VPS IP. Caddy gets the HTTPS certificate automatically. |
| Docker on the VPS | `curl -fsSL https://get.docker.com \| sh` |

## First deploy

```bash
# on the VPS
git clone <your repo> pulsefibre && cd pulsefibre

# 1. Secrets for the whole stack
cat > .env <<EOF
DOMAIN=admin.pulsefibre.ng
DB_PASSWORD=$(openssl rand -hex 24)
EOF

# 2. Backend settings
cp backend/.env.example backend/.env.production
nano backend/.env.production
```

Set these in `backend/.env.production`:

```env
NODE_ENV=production
DATABASE_URL=postgres://pulse:<DB_PASSWORD from .env>@db:5432/pulsefibre
JWT_SECRET=<openssl rand -hex 48>
ENCRYPTION_KEY=<openssl rand -hex 32>      # back this up somewhere safe; never change it
CORS_ORIGINS=https://admin.pulsefibre.ng
ADMIN_EMAIL=<your email>
ADMIN_PASSWORD=<a strong password>
NETWORK_MODE=manual                        # until the MikroTik arrives
```

```bash
# 3. Start everything (database, API, dashboard + HTTPS, nightly backups)
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f api   # wait for "PulseFibre API listening"
```

Open `https://admin.pulsefibre.ng` and sign in. Then:

1. **Money** page: check the line cost (₦30,000) and add your UPS purchase as a *Setup* expense.
2. **Money** page: fill in **How tenants pay you** (bank name, account number, account name). It's added to every renewal reminder.
3. **Tenants** page: add each tenant, then their phones' Wi-Fi (MAC) addresses.
4. When someone pays, open their page, choose **Record payment**, then **Send receipt on WhatsApp**.
5. **Router tasks** page: do each "Allow" or "Block" on the MTN router and tick it off.

## Updating

```bash
git pull && docker compose -f docker-compose.prod.yml up -d --build
```

Database migrations run automatically when the API starts.

## Backups

The `backup` service writes a compressed dump to `./backups` every night and keeps 14 days. **Copy them off the server** regularly (Google Drive, your laptop). A backup on the same server doesn't survive losing the server.

Restore:

```bash
docker compose -f docker-compose.prod.yml exec -T db pg_restore -U pulse -d pulsefibre --clean < backups/pulsefibre-2026-12-01.dump
```

Also keep a copy of `backend/.env.production`. Without `ENCRYPTION_KEY`, tenants' saved Wi-Fi passwords can't be read; you'd have to reset them.

## Monitoring

Point a free uptime monitor (e.g. UptimeRobot) at `https://admin.pulsefibre.ng/api/v1/health`. It returns `200` when the API and database are healthy, so you get an alert before tenants notice.
