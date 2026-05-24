# Approach

Pre-implementation thinking (the 30-minute "before code" phase): how I framed the problem, what I decided to optimize for, and why.

---

## 1. Reframing the Problem

The brief presents this as a freshness problem — free users see rates 30–60 min behind Google, so let's give them fresher data. That framing leads to "spend the $5/day budget on real-time refreshes."

But the metrics suggest the real bottleneck is **trust**, not freshness:

- **40 support tickets/week** for "wrong rates / service down" — the dominant failure mode in users' eyes is **unavailability**, not staleness.
- Free → paid conversion sits at **2% vs. 5% benchmark**. Travelers and freelancers checking forex don't need sub-second data; they need to feel the app is *credible* before they'd pay $9/month.
- A user who sees "Unable to fetch rates" once will not upgrade. A user who sees rates that are 30 seconds old will not notice.

**So the goal isn't real-time. It's never-broken, and visibly honest about its own state.**

This reframing decides what the $5/day budget is for: not chasing seconds of freshness, but funding a level of reliability that the free tier alone can't deliver.

---

## 2. What I'm Optimizing For (in priority order)

1. **Availability** — the API endpoint always returns *something* usable, even when both upstreams are down.
2. **Honesty** — every response carries a freshness label so the UI never lies. A stale rate marked "stale" is more trustworthy than a fresh rate with no metadata.
3. **Reasonable freshness** — fresh enough that no user comparing against Google would notice a discrepancy on a normal day. ~20s window is well inside human perception of "live."
4. **Budget discipline** — stay strictly under 5,000 upstream calls/day so the spend is predictable to finance.

Explicit non-goals: sub-second freshness, per-user personalization, "premium-feeling" UX gates (intent scoring, paywalled freshness tiers). These add complexity without addressing the trust gap.

---

## 3. Strategic Choices

### a. Multi-source with fallback, not single-source
- Primary: `open.er-api.com` (broad coverage, ~161 currencies).
- Fallback: Frankfurter / ECB (narrower coverage but extremely reliable).
- If both fail, serve whatever we last cached, labeled appropriately.

This directly attacks the "Unable to fetch" failure mode that drives support tickets.

### b. Server-side cache, persistent across restarts
A persistent cache (Neon Postgres, serverless) means:
- A cold deploy or crash doesn't blank out the data.
- Many concurrent users share one upstream call.
- We can serve stale-but-labeled data when both upstreams are down.

### c. USD-pivot + cross-rate derivation *(the key insight)*
Each upstream call returns rates from one base currency to every other currency. So:

- We always fetch with **USD as the base**.
- For any user-requested base, we derive cross-rates: `BASE→X = (USD→X) / (USD→BASE)`.

**Why this matters for the budget**: without this, supporting N display bases would cost N× the upstream calls. With it, the budget is independent of how many bases the UI exposes — supporting 1 or all 161 costs the same. This is what lets us afford a 20-second refresh window inside a $5/day budget.

### d. Lazy refresh, not background timer
Refresh happens on-request when the cached snapshot is older than the threshold. No background worker.

- Pro: we don't burn budget when no one is asking (important on free-tier hosting that sleeps).
- Con: first request after idle pays upstream latency. Acceptable for this audience.

### e. 20-second staleness window
86,400 s/day ÷ 20 s = **4,320 calls/day worst case**, leaving ~680 calls of headroom under the 5,000 budget. 20s is also well below "you can tell this is stale" for forex; users wouldn't perceive a difference vs. true real-time.

### f. Honest freshness labeling
Every response includes a `freshness` field: `fresh` (< 20s), `stale` (cache served because upstream is failing), `very_stale` (upstream has been down a while). The frontend surfaces this — green / yellow / red — so a user always knows what they're looking at. This converts a hidden risk into a visible quality signal, which paradoxically increases trust.

---

## 4. What the User Sees in Failure Modes

| Situation                                | API returns                         | UI shows                                  |
|------------------------------------------|--------------------------------------|-------------------------------------------|
| Happy path (cache fresh)                 | rates + `freshness: fresh`           | Green "Live" indicator                    |
| Cache stale but upstream OK              | fresh fetched rates + `freshness: fresh` | Green "Live"                          |
| Cache stale, both upstreams down         | last cached rates + `freshness: stale` or `very_stale` | Yellow/red "Updated Xs ago" |
| No cache and all upstreams down          | 503 with friendly error              | Friendly retry message, not a stack trace |

The "Unable to fetch" experience now requires a complete cold start *and* both upstreams down simultaneously — a much rarer event than "the primary API hiccupped."

---

## 5. What I'm Cutting to Ship in 60 Minutes

- User auth and the actual premium tier (out of scope — brief says assume it exists).
- Background refresh worker (a cron warmup would be nice; lazy refresh is good enough).
- Budget-tracking table / `/api/budget` endpoint (the threshold math *is* the budget control — adding tables is over-engineering for the timeframe).
- Historical charts UI (the data endpoint exists, the chart doesn't).
- Currency converter widget.
- Rate limiting (not where the bottleneck is for this assessment).
- Intent scoring / per-user differentiation (the simpler model — everyone shares one cache — both ships faster and is more equitable for free users).

---

## 6. What I'd Add With More Time

1. **Cron warmup ping** so the first user-visible request after idle doesn't pay upstream latency.
2. **Cross-source sanity check**: if upstream A's USD→EUR disagrees with upstream B's by more than X%, log it and prefer the more recently updated source. Handles the "conflicting data" question in the brief.
3. **Rate-change alerts**: with snapshots in Postgres, detecting > 1% moves is trivial — could become a paid-tier hook.
4. **Historical charts** off the existing `/api/history` endpoint.
5. **Health monitoring / alerting** when upstream fails N times in a row.
6. **A/B the freshness label wording** to see whether honesty actually moves conversion (the bet behind this whole approach).

---

## 7. The Bet

The whole strategy is one bet:

> Free users churn because the app feels unreliable, not because it feels slow.
> A boring, honest, never-broken free tier converts better than a flashy one that occasionally fails.

If this is right, the USD-pivot + 20s lazy cache delivers it for under $5/day with budget to spare. If it's wrong — if users really do leave because of latency rather than reliability — the architecture still leaves room to layer on a background refresher or a paid-tier real-time WebSocket without rewriting anything.
