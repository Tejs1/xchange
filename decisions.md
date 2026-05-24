# Technical Decisions

## API Choices

### Primary: ExchangeRate-API (open.er-api.com)
- **Why**: Reliable, fast, supports 161 currencies
- **Endpoint**: `https://open.er-api.com/v6/latest/{base}`
- **Note**: One call returns rates from `{base}` to every supported currency

### Fallback: Frankfurter API
- **Why**: Completely free, no API key required, backed by European Central Bank data
- **Endpoint**: `https://api.frankfurter.app/latest?from={base}`
- **Limitation**: Only supports ~30 major currencies

### Storage: Neon Postgres (serverless)
- **Why**: Survives restarts, hosted, zero local state, plays well with Render/Vercel deploys
- **Table**: `rates_cache` — rate snapshots keyed by base currency + timestamp

---

## $5/Day Budget Strategy: USD-Pivot + Lazy Cache

### The Budget

```
Budget: 5,000 API calls / day
24 hours = 86,400 seconds
Minimum interval = 86,400 ÷ 5,000 ≈ 17.3 seconds

With STALE_THRESHOLD = 20s:
  worst-case daily calls = 86,400 ÷ 20 = 4,320
  buffer = 5,000 − 4,320 = 680 calls (retries, cold starts, edge cases)
```

### The Pivot-Base Insight

Each upstream call returns **every conversion rate** from a single base currency. So we only ever fetch with **USD as the base**, cache it, and derive any other base via cross-rates:

```
BASE→X = (USD→X) / (USD→BASE)
```

This means a user switching the displayed base currency in the UI costs **zero extra upstream calls** — all bases share the same cached USD snapshot.

Without this pivot, N base currencies would consume N× the budget. With it, the budget is independent of how many bases the UI exposes.

### How It Works (Lazy, Not Background)

There is no background timer. The cache is refreshed on demand when a request arrives and the cached USD snapshot is older than `STALE_THRESHOLD`.

```
GET /api/rates?base=EUR
  ├─ Read latest USD snapshot from Postgres
  ├─ If age < 20s   → rebase to EUR, return (no upstream call)
  ├─ Else           → fetch USD from upstream, store, rebase, return
  └─ If upstream fails but cache exists → return stale, mark freshness
```

Trade-off vs. a background refresher: lazy refresh means the first request after a long idle period pays the upstream latency. In exchange we don't spend budget when no one is asking — important on free/serverless hosting where the process may sleep anyway.

### Freshness Indicators

| Data Age      | `freshness` field | Meaning                              |
|---------------|-------------------|--------------------------------------|
| < 20 s        | `fresh`           | Within cache window                  |
| 20 s – 2 min  | `stale`           | Cache used because upstream failed   |
| > 2 min       | `very_stale`      | Upstream has been failing for a while |

---

## Fallback Strategy

```
On upstream fetch:
1. Try open.er-api.com (USD base)
   ├─ Success → save to Postgres, source = "open.er-api.com"
   └─ Fail    → Try Frankfurter (USD base)
                ├─ Success → save, source = "frankfurter"
                └─ Fail    → If any cached row exists, return it as stale;
                             otherwise 503.
```

The cross-rate rebase runs after the fetch step against whichever USD snapshot we have (fresh or stale). It does not care which upstream produced the snapshot.

---

## Postgres Schema

```sql
CREATE TABLE rates_cache (
  id             SERIAL PRIMARY KEY,
  base_currency  TEXT NOT NULL,           -- always 'USD' under the pivot strategy
  rates_json     JSONB NOT NULL,
  source         TEXT NOT NULL,           -- 'open.er-api.com' | 'frankfurter'
  fetched_at     TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_rates_base_fetched
  ON rates_cache(base_currency, fetched_at DESC);
```

After each insert, rows beyond the most recent 100 per base are deleted, so the table cannot grow unbounded.

---

## What Changed From Earlier Drafts

| Aspect           | Earlier draft                        | Current                                  |
|------------------|--------------------------------------|------------------------------------------|
| Storage          | SQLite                               | Neon Postgres (serverless)               |
| Refresh model    | Background timer every 20 s          | Lazy: refresh on request when stale      |
| Multi-base       | Refresh each base separately         | Always fetch USD, derive others via cross-rates |
| Budget tracking  | `api_usage` table + `/api/budget`    | Cut — implicit via `STALE_THRESHOLD`     |
| User intent      | Cookie + intent scoring              | Cut — everyone gets the same cache       |

---

## Cut To Ship

- ❌ Background refresh worker (would burn budget while idle; Render free tier sleeps anyway)
- ❌ Budget-usage table and `/api/budget` endpoint (the threshold math is the budget control)
- ❌ User intent scoring / per-user tracking
- ❌ Historical charts (data is there in `/api/history`, no UI)
- ❌ WebSocket push

## Would Add With More Time

1. **Background warmup ping** on a free cron so the first user-visible request doesn't pay cold-start + upstream latency.
2. **Rate-change detection** — compare consecutive snapshots, alert on > 1% moves.
3. **Historical charts** — `/api/history` already returns rebased history per base.
4. **Health alerting** if upstream fails N times in a row.
5. **Redis** in front of Postgres if we ever outgrow a single serverless DB.

---

## Why This Approach

The pivot-base strategy is the load-bearing decision: it decouples the budget from the number of base currencies the UI exposes. Without it, supporting USD/EUR/GBP would triple upstream calls; with it, supporting all 161 costs the same as supporting one.

The lazy cache (vs. a background timer) is the conservative choice for a hosted free-tier deploy: we never spend budget on requests that nobody made. The cost is a slower first request after idle, which is acceptable for this app.

Everything else — fallback chain, freshness labels, history endpoint — exists to make those two decisions robust in practice.
