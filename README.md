# XChange - Currency Exchange Rate Aggregator

A reliable currency exchange rate service for free-tier users, built with Node.js/Express and React.

## Initial Thought Process

**Problem Analysis:**
The core issue isn't that free users need real-time data - it's that they need *reliable* data they can trust. "Unable to fetch rates" errors and visibly stale data (30-60 min behind Google) destroy trust before users even consider upgrading.

**Strategy:**
1. **Redundancy over speed**: Multiple free API sources with graceful fallback
2. **Transparency over hiding problems**: Show data freshness honestly rather than hiding it
3. **Availability over freshness**: Stale data with clear indication > "Service unavailable"
4. **Cache aggressively**: Server-side caching reduces API dependency and ensures fast responses

**Key Insight:**
Free users checking rates for travel planning don't need rates that are 5 seconds old vs 5 minutes old. They need to NOT see "Unable to fetch" when they're trying to decide if they should exchange money today or tomorrow.

## Quick Start

### Backend

```bash
cd backend
npm install
npm start
```

Backend runs at http://localhost:8000

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend runs at http://localhost:5173

## API Endpoints

### GET /api/rates
Returns current exchange rates with freshness metadata.

**Query params:**
- `base` (optional): Base currency code (default: USD)

**Response:**
```json
{
  "base": "USD",
  "rates": {
    "EUR": 0.9234,
    "GBP": 0.7891,
    "...": "..."
  },
  "timestamp": "2026-05-24T10:30:00.000Z",
  "source": "open.er-api.com",
  "age_seconds": 0,
  "freshness": "fresh",
  "cached": false
}
```

`source` is one of `"open.er-api.com"` or `"frankfurter"`. `freshness` is one of `"fresh"` (< 20s), `"stale"` (20s–2min, upstream failing), `"very_stale"` (> 2min, upstream failing).

### GET /api/health
Health check endpoint. Reports DB connectivity and cache age.

### GET /api/history
Returns recent rate snapshots (rebased to the requested `base`) for trend/history views.

**Query params:**
- `base` (optional): Base currency code (default: USD)
- `limit` (optional): Max rows to return, capped at 100 (default: 50)

## Architecture

```
┌─────────────┐     ┌──────────────────────────────────────────────┐
│   React     │────▶│  Express Backend                             │
│   Frontend  │     │  ┌────────────────────────────────────────┐  │
└─────────────┘     │  │ GET /api/rates?base=EUR                │  │
                    │  │                                        │  │
                    │  │  1. Read latest USD snapshot (Postgres)│  │
                    │  │  2. If age < 20s → rebase to EUR,      │  │
                    │  │     return (no upstream call)          │  │
                    │  │  3. Else fetch USD upstream:           │  │
                    │  │     ├─ open.er-api.com                 │  │
                    │  │     └─ frankfurter (fallback)          │  │
                    │  │  4. Save, rebase, return               │  │
                    │  │  5. If upstream fails but cache exists │  │
                    │  │     → return stale with freshness flag │  │
                    │  └────────────────────────────────────────┘  │
                    │                                              │
                    │  No background timer — refresh is lazy,      │
                    │  triggered by user requests.                 │
                    └──────────────────────────────────────────────┘
```

### USD-Pivot Strategy

All upstream fetches use USD as the base. Any other requested base is derived
from the cached USD snapshot via cross-rates:

```
BASE→X = (USD→X) / (USD→BASE)
```

This decouples the upstream budget from the number of base currencies the UI
exposes — supporting one base or all 161 costs the same. With
`STALE_THRESHOLD = 20s`, worst-case upstream usage is 4,320 calls/day,
comfortably under the 5,000/day budget. See `decisions.md` for the full
rationale.

## Tech Stack

- **Backend**: Node.js 18+, Express, Neon PostgreSQL
- **Frontend**: React 18, Vite
- **APIs**: ExchangeRate-API (primary), Frankfurter/ECB (fallback)

## Environment Variables

### Backend
- `DATABASE_URL`: Neon PostgreSQL connection string

### Frontend
- `VITE_API_URL`: Backend URL (default: http://localhost:8000)

## What's Included

- Multi-source upstream with graceful fallback (open.er-api.com → Frankfurter)
- Persistent server-side cache (Neon Postgres)
- USD-pivot + cross-rate derivation — every base served from one cached snapshot
- 20-second lazy refresh, capped at 4,320 upstream calls/day
- Freshness indicators (fresh / stale / very_stale)
- Rate history endpoint (`/api/history`)
- Responsive UI with popular currencies highlighted

## What's NOT Included (Cut for time)

- User authentication
- Premium tier implementation
- Background warmup worker (lazy refresh means first request after idle pays upstream latency)
- Historical charts UI (data is available via `/api/history`)
- Currency converter
- Rate limiting
