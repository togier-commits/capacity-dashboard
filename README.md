# Capacity Dashboard

A Cloudflare Worker application to track support capacity vs customer demand.

## Features

- **Total Staff** by skill group (TANDA departments) and region
- **Scheduled Staff** (utilization rate) from TANDA shifts
- **Cases Created/Resolved** from Salesforce
- **Team Breakdown** by manager's direct reports
- **Date Range Selection** with YoY comparison
- **Granularity Options** - daily, weekly, monthly, quarterly

## Architecture

```
Cloudflare Workers + D1 + Hono
       │
       ├── TANDA API (staff, shifts, leave)
       └── Salesforce API (cases)
```

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create D1 database

```bash
npx wrangler d1 create capacity-db
```

Update `wrangler.toml` with the database ID from the output.

### 3. Run migrations

```bash
# Local
npm run db:migrate

# Production
npm run db:migrate:prod
```

### 4. Configure secrets

Copy `.dev.vars.example` to `.dev.vars` and fill in your credentials:

```bash
cp .dev.vars.example .dev.vars
```

For production, set secrets via wrangler:

```bash
npx wrangler secret put TANDA_ACCESS_TOKEN
npx wrangler secret put SF_USERNAME
npx wrangler secret put SF_PASSWORD
npx wrangler secret put SF_SECURITY_TOKEN
npx wrangler secret put SF_CLIENT_ID
npx wrangler secret put SF_CLIENT_SECRET
```

### 5. Run locally

```bash
npm run dev
```

### 6. Deploy

```bash
npm run deploy
```

## API Endpoints

### Capacity Overview
```
GET /api/capacity/overview
  ?start=2025-01-01
  &end=2025-03-01
  &granularity=daily|weekly|monthly|quarterly
  &department=NSE,CDN
  &region=NAMER,EMEA
```

### YoY Comparison
```
GET /api/capacity/yoy
  ?start=2025-01-01
  &end=2025-03-01
  &granularity=weekly
```

### Team Breakdown
```
GET /api/capacity/by-team
  ?start=2025-01-01
  &end=2025-03-01
  &managerId=12345
```

### Departments List
```
GET /api/departments
```

### Sync Management
```
POST /api/sync/trigger
  { "backfillDays": 365 }  // Optional: backfill historical data

GET /api/sync/status
```

## Data Sync

Data is synced daily at 6am UTC via cron trigger. You can also trigger a manual sync:

```bash
curl -X POST https://your-worker.workers.dev/api/sync/trigger
```

To backfill historical data (up to 365 days):

```bash
curl -X POST https://your-worker.workers.dev/api/sync/trigger \
  -H "Content-Type: application/json" \
  -d '{"backfillDays": 365}'
```

## Dashboard

Access the dashboard at `/dashboard` after deployment.

## Development

```bash
# Type check
npm run typecheck

# Local dev server
npm run dev
```
