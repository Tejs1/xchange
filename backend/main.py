"""
Currency Exchange Rate Aggregator

Strategy: Proactive Premium Cache Refresh
=========================================
Instead of using the $5/day premium budget reactively for individual high-intent
users, we use it proactively to maintain a constantly fresh cache for ALL free users.

Math:
- $5/day = 5,000 API calls
- 24 hours = 86,400 seconds
- 86,400 / 5,000 = 17.28 seconds per call
- Using 20-second intervals = 4,320 calls/day (leaves 680 buffer for errors/retries)

Result: ALL free users get data that's never more than ~20 seconds stale.
This is dramatically better than the previous approach where only high-intent
users got fresh data.
"""

import asyncio
import json
import sqlite3
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional

import httpx
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize database and start background refresh"""
    init_db()
    print(f"""
    ========================================
    Currency Exchange Rate Aggregator
    ========================================
    Strategy: Proactive Premium Cache Refresh
    Refresh Interval: {PREMIUM_REFRESH_INTERVAL} seconds
    Daily Budget: {DAILY_PREMIUM_BUDGET} calls
    Expected Usage: {86400 // PREMIUM_REFRESH_INTERVAL} calls/day
    Buffer: {DAILY_PREMIUM_BUDGET - 86400 // PREMIUM_REFRESH_INTERVAL} calls

    All free users will see data < {PREMIUM_REFRESH_INTERVAL}s old!
    ========================================
    """)
    # Start background task
    task = asyncio.create_task(proactive_premium_refresh())
    yield
    # Cleanup on shutdown
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


app = FastAPI(title="Currency Exchange Rate Aggregator", lifespan=lifespan)

# CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# =============================================================================
# DATABASE CONFIGURATION
# =============================================================================

DB_PATH = Path(__file__).parent / "exchange_rates.db"


def init_db():
    """Initialize SQLite database with required tables"""
    with get_db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS rates_cache (
                id INTEGER PRIMARY KEY,
                base_currency TEXT NOT NULL,
                rates_json TEXT NOT NULL,
                source TEXT NOT NULL,
                fetched_at TIMESTAMP NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        conn.execute("""
            CREATE INDEX IF NOT EXISTS idx_rates_base_fetched
            ON rates_cache(base_currency, fetched_at DESC)
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS api_usage (
                id INTEGER PRIMARY KEY,
                date TEXT NOT NULL UNIQUE,
                premium_calls INTEGER DEFAULT 0,
                free_calls INTEGER DEFAULT 0,
                errors INTEGER DEFAULT 0
            )
        """)
        conn.commit()


@contextmanager
def get_db():
    """Context manager for database connections"""
    conn = sqlite3.connect(DB_PATH, detect_types=sqlite3.PARSE_DECLTYPES)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


# =============================================================================
# CACHE CONFIGURATION
# =============================================================================

# Proactive refresh interval (using $5/day budget strategically)
# 86400 seconds/day ÷ 5000 calls = 17.28 seconds minimum
# Using 20 seconds for safety buffer
PREMIUM_REFRESH_INTERVAL = 20  # seconds

# Fallback cache TTL (if premium refresh fails, use free APIs)
FREE_CACHE_TTL = 300  # 5 minutes

# How old data can be before we show "stale" indicator
STALE_THRESHOLD = 30  # seconds (since we refresh every 20s, 30s = missed one refresh)
VERY_STALE_THRESHOLD = 120  # 2 minutes = something is wrong

# =============================================================================
# BUDGET TRACKING
# =============================================================================

DAILY_PREMIUM_BUDGET = 5000


def get_today_usage() -> dict:
    """Get today's API usage stats"""
    today = datetime.utcnow().strftime("%Y-%m-%d")
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM api_usage WHERE date = ?", (today,)
        ).fetchone()
        if row:
            return dict(row)
        # Create today's record
        conn.execute(
            "INSERT INTO api_usage (date, premium_calls, free_calls, errors) VALUES (?, 0, 0, 0)",
            (today,),
        )
        conn.commit()
        return {"date": today, "premium_calls": 0, "free_calls": 0, "errors": 0}


def increment_usage(call_type: str = "premium"):
    """Increment API usage counter"""
    today = datetime.utcnow().strftime("%Y-%m-%d")
    column = f"{call_type}_calls" if call_type in ["premium", "free"] else "errors"
    with get_db() as conn:
        conn.execute(
            f"""
            INSERT INTO api_usage (date, {column}) VALUES (?, 1)
            ON CONFLICT(date) DO UPDATE SET {column} = {column} + 1
        """,
            (today,),
        )
        conn.commit()


def get_remaining_budget() -> int:
    """Get remaining premium API calls for today"""
    usage = get_today_usage()
    return max(0, DAILY_PREMIUM_BUDGET - usage["premium_calls"])


# =============================================================================
# CACHE OPERATIONS
# =============================================================================


def save_rates_to_db(base: str, rates: dict, source: str):
    """Save rates to SQLite database"""
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO rates_cache (base_currency, rates_json, source, fetched_at)
            VALUES (?, ?, ?, ?)
        """,
            (base, json.dumps(rates), source, datetime.utcnow()),
        )
        conn.commit()

        # Keep only last 1000 records per currency to prevent DB bloat
        conn.execute(
            """
            DELETE FROM rates_cache
            WHERE base_currency = ? AND id NOT IN (
                SELECT id FROM rates_cache
                WHERE base_currency = ?
                ORDER BY fetched_at DESC LIMIT 1000
            )
        """,
            (base, base),
        )
        conn.commit()


def get_latest_rates(base: str = "USD") -> Optional[dict]:
    """Get the most recent rates from database"""
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT rates_json, source, fetched_at
            FROM rates_cache
            WHERE base_currency = ?
            ORDER BY fetched_at DESC LIMIT 1
        """,
            (base,),
        ).fetchone()

        if row:
            fetched_at = (
                datetime.fromisoformat(row["fetched_at"])
                if isinstance(row["fetched_at"], str)
                else row["fetched_at"]
            )
            return {
                "rates": json.loads(row["rates_json"]),
                "source": row["source"],
                "fetched_at": fetched_at,
            }
    return None


# =============================================================================
# API FETCHING FUNCTIONS
# =============================================================================


async def fetch_premium_api(base: str = "USD") -> Optional[dict]:
    """
    Fetch from premium API.
    In production, this would be a paid API like Open Exchange Rates, XE, or Fixer.
    For demo, we use the same free API but track it separately.
    """
    if get_remaining_budget() <= 0:
        print(f"Premium budget exhausted for today")
        return None

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(f"https://open.er-api.com/v6/latest/{base}")
            if response.status_code == 200:
                data = response.json()
                if data.get("result") == "success":
                    increment_usage("premium")
                    return {
                        "rates": data.get("rates", {}),
                        "source": "premium",
                        "base": base,
                    }
    except Exception as e:
        print(f"Premium API failed: {e}")
        increment_usage("errors")
    return None


async def fetch_free_api(base: str = "USD") -> Optional[dict]:
    """Fetch from free tier API (fallback)"""
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(f"https://open.er-api.com/v6/latest/{base}")
            if response.status_code == 200:
                data = response.json()
                if data.get("result") == "success":
                    increment_usage("free")
                    return {
                        "rates": data.get("rates", {}),
                        "source": "free-api",
                        "base": base,
                    }
    except Exception as e:
        print(f"Free API failed: {e}")

    # Try Frankfurter as backup
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(
                f"https://api.frankfurter.app/latest?from={base}"
            )
            if response.status_code == 200:
                data = response.json()
                rates = data.get("rates", {})
                rates[base] = 1.0
                increment_usage("free")
                return {"rates": rates, "source": "frankfurter", "base": base}
    except Exception as e:
        print(f"Frankfurter API failed: {e}")
        increment_usage("errors")

    return None


# =============================================================================
# BACKGROUND REFRESH TASK
# =============================================================================


async def proactive_premium_refresh():
    """
    Background task that refreshes the cache every 20 seconds using premium API.
    This is the KEY INNOVATION: instead of reactive per-user premium calls,
    we proactively maintain fresh data for everyone.

    Budget math:
    - 86,400 seconds/day ÷ 20 seconds = 4,320 calls/day
    - Budget: 5,000 calls/day
    - Buffer: 680 calls for retries/errors
    """
    base_currencies = ["USD"]  # Can expand to ["USD", "EUR", "GBP"] if needed

    while True:
        for base in base_currencies:
            try:
                # Try premium API first
                result = await fetch_premium_api(base)

                # Fallback to free API if premium fails or budget exhausted
                if not result:
                    result = await fetch_free_api(base)

                if result:
                    save_rates_to_db(base, result["rates"], result["source"])
                    remaining = get_remaining_budget()
                    print(
                        f"[{datetime.utcnow().strftime('%H:%M:%S')}] Cache refreshed for {base} | Source: {result['source']} | Budget remaining: {remaining}"
                    )
                else:
                    print(
                        f"[{datetime.utcnow().strftime('%H:%M:%S')}] Failed to refresh cache for {base}"
                    )

            except Exception as e:
                print(f"Background refresh error: {e}")

        await asyncio.sleep(PREMIUM_REFRESH_INTERVAL)


# =============================================================================
# API ENDPOINTS
# =============================================================================


@app.get("/")
async def root():
    return {
        "status": "ok",
        "service": "Currency Exchange Rate Aggregator",
        "strategy": "Proactive 20-second refresh using $5/day premium budget",
    }


@app.get("/api/rates")
async def get_rates(
    request: Request,
    response: Response,
    base: str = "USD",
):
    """
    Get current exchange rates.

    All users get the same fresh data from our proactively-refreshed cache.
    Data is never more than ~20 seconds old (unless there's an error).
    """
    # Get latest rates from database
    cached = get_latest_rates(base)

    if not cached:
        # No cached data - try to fetch directly
        result = await fetch_free_api(base)
        if result:
            save_rates_to_db(base, result["rates"], result["source"])
            cached = get_latest_rates(base)
        else:
            raise HTTPException(
                status_code=503,
                detail="Unable to fetch exchange rates. Please try again later.",
            )

    # Calculate age
    age_seconds = (datetime.utcnow() - cached["fetched_at"]).total_seconds()

    # Determine freshness
    if age_seconds < STALE_THRESHOLD:
        freshness = "fresh"
    elif age_seconds < VERY_STALE_THRESHOLD:
        freshness = "stale"
    else:
        freshness = "very_stale"

    # Get budget info
    usage = get_today_usage()

    return {
        "base": base,
        "rates": cached["rates"],
        "timestamp": cached["fetched_at"].isoformat(),
        "source": cached["source"],
        "age_seconds": int(age_seconds),
        "freshness": freshness,
        "tier": "premium" if cached["source"] == "premium" else "free",
        "_meta": {
            "refresh_interval": PREMIUM_REFRESH_INTERVAL,
            "premium_calls_today": usage["premium_calls"],
            "premium_budget_remaining": get_remaining_budget(),
            "strategy": "proactive_refresh",
        },
    }


@app.get("/api/health")
async def health_check():
    """Health check endpoint"""
    cached = get_latest_rates("USD")
    usage = get_today_usage()

    age_seconds = None
    if cached:
        age_seconds = (datetime.utcnow() - cached["fetched_at"]).total_seconds()

    return {
        "status": "healthy",
        "cache_age_seconds": int(age_seconds) if age_seconds else None,
        "refresh_interval": PREMIUM_REFRESH_INTERVAL,
        "premium_calls_today": usage["premium_calls"],
        "free_calls_today": usage["free_calls"],
        "errors_today": usage["errors"],
        "premium_budget_remaining": get_remaining_budget(),
        "strategy": "proactive_20s_refresh",
    }


@app.get("/api/budget")
async def get_budget_status():
    """Get premium API budget status"""
    usage = get_today_usage()

    # Calculate projected usage
    now = datetime.utcnow()
    seconds_into_day = now.hour * 3600 + now.minute * 60 + now.second
    calls_per_second = usage["premium_calls"] / max(seconds_into_day, 1)
    projected_daily = int(calls_per_second * 86400)

    return {
        "daily_budget": DAILY_PREMIUM_BUDGET,
        "used_today": usage["premium_calls"],
        "remaining": get_remaining_budget(),
        "refresh_interval_seconds": PREMIUM_REFRESH_INTERVAL,
        "expected_daily_usage": 86400 // PREMIUM_REFRESH_INTERVAL,  # 4320 calls
        "projected_usage": projected_daily,
        "budget_health": "good"
        if projected_daily < DAILY_PREMIUM_BUDGET
        else "warning",
        "date": usage["date"],
    }


@app.get("/api/history")
async def get_rate_history(base: str = "USD", limit: int = 100):
    """Get recent rate history (useful for charts)"""
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT rates_json, source, fetched_at
            FROM rates_cache
            WHERE base_currency = ?
            ORDER BY fetched_at DESC
            LIMIT ?
        """,
            (base, limit),
        ).fetchall()

        return {
            "base": base,
            "count": len(rows),
            "history": [
                {
                    "rates": json.loads(row["rates_json"]),
                    "source": row["source"],
                    "fetched_at": row["fetched_at"] if isinstance(row["fetched_at"], str) else row["fetched_at"].isoformat(),
                }
                for row in rows
            ],
        }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
