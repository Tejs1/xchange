# Technical Decisions

## API Choices

### Primary: ExchangeRate-API (premium via $5 budget)
- **Why**: Reliable, fast, supports 161 currencies
- **Endpoint**: `https://open.er-api.com/v6/latest/{base}`
- **Usage**: Called every 20 seconds via background job

### Fallback: Frankfurter API
- **Why**: Completely free, no API key required, backed by European Central Bank data
- **Endpoint**: `https://api.frankfurter.app/latest?from={base}`
- **Limitation**: Only supports ~30 major currencies

### Storage: SQLite
- **Why**: Persistent cache survives server restarts, enables rate history, zero configuration
- **Tables**: `rates_cache` (rate snapshots), `api_usage` (budget tracking)

---

## $5/Day Budget Strategy: PROACTIVE REFRESH

### The Insight

**New approach (proactive):** Use premium budget to refresh cache every 20 seconds
- Result: ALL free users get data that's never more than 20 seconds old

### The Math

```
Budget: $5/day = 5,000 API calls
24 hours = 86,400 seconds

Minimum interval = 86,400 ÷ 5,000 = 17.28 seconds

Using 20-second intervals:
- Calls per day = 86,400 ÷ 20 = 4,320 calls
- Budget remaining = 5,000 - 4,320 = 680 calls buffer
- Buffer covers: retries, errors, multiple base currencies
```

### Why This Is Better

| Metric | Reactive (Old) | Proactive (New) |
|--------|---------------|-----------------|
| Users with fresh data | ~10% (high-intent) | 100% |
| Max staleness | 5-10 minutes | 20 seconds |
| Complexity | High (intent scoring) | Low (simple timer) |
| Fairness | Unequal | Equal |
| Implementation | Complex | Simple |

### How It Works

```
Background Task (runs continuously):
┌─────────────────────────────────────────┐
│  Every 20 seconds:                      │
│  1. Call premium API                    │
│  2. Save rates to SQLite                │
│  3. Log remaining budget                │
│  4. Sleep 20 seconds                    │
│  5. Repeat                              │
└─────────────────────────────────────────┘

User Request:
┌─────────────────────────────────────────┐
│  1. Query SQLite for latest rates       │
│  2. Calculate age (usually < 20s)       │
│  3. Return with freshness indicator     │
│  4. No API call needed!                 │
└─────────────────────────────────────────┘
```

### Freshness Indicators (Updated)

| Data Age | What User Sees |
|----------|---------------|
| < 30 seconds | Green "Live" badge |
| 30s - 2 min | Yellow "Updated Xs ago" |
| > 2 minutes | Red "Data may be outdated" (means refresh failed) |

### Budget Monitoring

The `/api/budget` endpoint shows:
```json
{
  "daily_budget": 5000,
  "used_today": 2160,
  "remaining": 2840,
  "refresh_interval_seconds": 20,
  "expected_daily_usage": 4320,
  "projected_usage": 4320,
  "budget_health": "good"
}
```

---

## Fallback Strategy

```
Background Refresh:
1. Try Premium API
   ├─ Success → Save to SQLite, mark as "premium"
   └─ Fail (or budget exhausted) → Try Free API
              ├─ Success → Save to SQLite, mark as "free-api"
              └─ Fail → Try Frankfurter
                        ├─ Success → Save to SQLite, mark as "frankfurter"
                        └─ Fail → Log error, retry next cycle

User Request:
1. Query SQLite for latest rates
   ├─ Found → Return (always fast, ~1ms)
   └─ Not found → Fetch directly from free API (first request only)
```

---

## SQLite Schema

```sql
-- Stores all rate snapshots (enables history/charts)
CREATE TABLE rates_cache (
    id INTEGER PRIMARY KEY,
    base_currency TEXT NOT NULL,
    rates_json TEXT NOT NULL,
    source TEXT NOT NULL,          -- 'premium', 'free-api', 'frankfurter'
    fetched_at TIMESTAMP NOT NULL
);

-- Tracks daily API usage for budget management
CREATE TABLE api_usage (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL UNIQUE,
    premium_calls INTEGER DEFAULT 0,
    free_calls INTEGER DEFAULT 0,
    errors INTEGER DEFAULT 0
);
```

---

## What Changed From Original Design

| Aspect | Before | After |
|--------|--------|-------|
| Cache storage | In-memory dict | SQLite |
| Refresh strategy | On-demand + 5min background | Proactive 20s |
| Premium budget use | Reactive (high-intent users) | Proactive (everyone) |
| User tracking | Cookie + intent scoring | Removed (not needed) |
| Max staleness | 5+ minutes | 20 seconds |
| Complexity | High | Low |

---

## What I Cut to Ship

- ❌ User intent scoring (no longer needed)
- ❌ Per-user tracking (no longer needed)
- ❌ Premium tier differentiation (everyone gets fresh data now)
- ❌ Historical charts (DB supports it, UI doesn't)
- ❌ Multiple base currencies in background refresh (easy to add)
- ❌ WebSocket for push updates

## What I'd Add With More Time

1. **Multiple base currencies**: Refresh USD, EUR, GBP every 20s each (uses 3x budget but covers most users)

2. **Rate change detection**: Compare consecutive fetches, alert on >1% changes

3. **Historical charts**: Data is in SQLite, just need UI

4. **Adaptive refresh rate**: Slow down to 30s during low-traffic hours to save budget

5. **Health alerting**: Notify if refresh fails 3+ times in a row

6. **Redis migration**: For multi-server deployments

---

## Why This Approach Wins

The original reactive approach tried to be clever: "let's only give premium data to users who deserve it." But this created:
- Complexity (intent scoring logic)
- Inequality (only some users benefit)
- Unpredictability (users don't know if they'll get fresh data)

The proactive approach is simple and fair:
- **Every free user gets 20-second-fresh data**
- **No complex scoring logic**
- **Predictable, consistent experience**
- **Budget is fully utilized for maximum benefit**

The insight is that $5/day is enough to serve EVERYONE well, not just a few users. We were overcomplicating it.

---

## Other Thoughts

- SQLite is perfect here: single-file, zero config, survives restarts, handles our scale easily

- The 20-second refresh means users never need to click "Refresh" - data is always fresh

- Keeping rate history in SQLite opens future possibilities: "EUR is at weekly low" alerts, trend charts, etc.

- This approach scales to 10,000+ concurrent users with zero additional API calls (they all read from SQLite)

- The premium budget buffer (680 calls) handles: server restarts, API retries, adding more base currencies
