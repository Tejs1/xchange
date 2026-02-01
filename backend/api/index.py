"""
Currency Exchange Rate API - Vercel Serverless Adapter
Fetches rates on-demand from external APIs (serverless-compatible)
"""

import json
from datetime import datetime
from typing import Optional

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Currency Exchange Rate API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def fetch_rates(base: str = "USD") -> Optional[dict]:
    """Fetch rates from external APIs"""
    # Try primary API
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(f"https://open.er-api.com/v6/latest/{base}")
            if response.status_code == 200:
                data = response.json()
                if data.get("result") == "success":
                    return {
                        "rates": data.get("rates", {}),
                        "source": "open.er-api.com",
                        "base": base,
                    }
    except Exception as e:
        print(f"Primary API failed: {e}")

    # Fallback to Frankfurter
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(
                f"https://api.frankfurter.app/latest?from={base}"
            )
            if response.status_code == 200:
                data = response.json()
                rates = data.get("rates", {})
                rates[base] = 1.0
                return {"rates": rates, "source": "frankfurter", "base": base}
    except Exception as e:
        print(f"Frankfurter API failed: {e}")

    return None


@app.get("/")
async def root():
    return {
        "status": "ok",
        "service": "Currency Exchange Rate API",
        "mode": "serverless",
    }


@app.get("/api/rates")
async def get_rates(base: str = "USD"):
    """Get current exchange rates"""
    result = await fetch_rates(base)

    if not result:
        raise HTTPException(
            status_code=503,
            detail="Unable to fetch exchange rates. Please try again later.",
        )

    return {
        "base": base,
        "rates": result["rates"],
        "timestamp": datetime.utcnow().isoformat(),
        "source": result["source"],
        "freshness": "fresh",
        "tier": "free",
    }


@app.get("/api/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "mode": "serverless",
        "timestamp": datetime.utcnow().isoformat(),
    }
