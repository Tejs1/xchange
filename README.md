# XChange - Currency Exchange Rate Aggregator

A reliable currency exchange rate service for free-tier users, built with FastAPI and React.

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
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
python main.py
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
  "rates": {
    "EUR": 0.9234,
    "GBP": 0.7891,
    ...
  },
  "timestamp": "2024-01-15T10:30:00",
  "source": "exchangerate-api",
  "cached": false,
  "age_seconds": 0,
  "freshness": "fresh"
}
```

### GET /api/health
Health check endpoint for monitoring.

## Architecture

```
┌─────────────┐     ┌─────────────────────────────────────────┐
│   React     │────▶│  FastAPI Backend                        │
│   Frontend  │     │  ┌─────────────────────────────────┐   │
└─────────────┘     │  │ /api/rates                       │   │
                    │  │                                  │   │
                    │  │  1. Check cache (TTL: 5min)      │   │
                    │  │     ↓ miss                       │   │
                    │  │  2. Try ExchangeRate-API         │   │
                    │  │     ↓ fail                       │   │
                    │  │  3. Try Frankfurter API          │   │
                    │  │     ↓ fail                       │   │
                    │  │  4. Return stale cache           │   │
                    │  │     ↓ no cache                   │   │
                    │  │  5. Return 503 error             │   │
                    │  └─────────────────────────────────┘   │
                    │                                         │
                    │  Background: Refresh cache every 5min   │
                    └─────────────────────────────────────────┘
```

## Tech Stack

- **Backend**: Python 3.10+, FastAPI, httpx (async HTTP client)
- **Frontend**: React 18, Vite
- **APIs**: ExchangeRate-API (primary), Frankfurter/ECB (fallback)

## Environment Variables

### Frontend
- `VITE_API_URL`: Backend URL (default: http://localhost:8000)

## What's Included

- Multi-source API aggregation with fallback
- Server-side caching with background refresh
- Freshness indicators (Live/Stale/Very Stale)
- Graceful error handling
- Responsive UI
- Popular currencies highlighted

## What's NOT Included (Cut for time)

- User authentication
- Premium tier implementation
- Database persistence
- Historical data
- Currency converter
- Multiple base currencies
- Rate limiting
