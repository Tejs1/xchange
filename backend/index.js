import { neon } from "@neondatabase/serverless";
import cors from "cors";
import express from "express";

const app = express();
app.use(cors());
app.use(express.json());

// Database connection
const sql = neon(process.env.DATABASE_URL);

// Cache settings
const STALE_THRESHOLD = 20; // seconds
const VERY_STALE_THRESHOLD = 120; // 2 minutes

// All upstream fetches use this base; other bases are derived via cross-rates.
// 86,400s/day ÷ STALE_THRESHOLD caps daily upstream calls — keep under 5,000/day quota.
const PIVOT_BASE = "USD";

// Convert USD-based rates to an arbitrary base via cross-rates.
// rates[X] is USD→X, so BASE→X = (USD→X) / (USD→BASE).
function rebase(usdRates, base) {
	if (base === PIVOT_BASE) return usdRates;
	const pivotToBase = usdRates[base];
	if (!pivotToBase) return null;
	const out = {};
	for (const code in usdRates) {
		out[code] = usdRates[code] / pivotToBase;
	}
	out[PIVOT_BASE] = 1 / pivotToBase;
	out[base] = 1;
	return out;
}

// Initialize database tables
async function initDb() {
	try {
		await sql`
      CREATE TABLE IF NOT EXISTS rates_cache (
        id SERIAL PRIMARY KEY,
        base_currency TEXT NOT NULL,
        rates_json JSONB NOT NULL,
        source TEXT NOT NULL,
        fetched_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
		await sql`
      CREATE INDEX IF NOT EXISTS idx_rates_base_fetched
      ON rates_cache(base_currency, fetched_at DESC)
    `;
		console.log("Database initialized");
	} catch (e) {
		console.log("DB init error:", e.message);
	}
}

// Save rates to database
async function saveRates(base, rates, source) {
	try {
		await sql`
      INSERT INTO rates_cache (base_currency, rates_json, source, fetched_at)
      VALUES (${base}, ${JSON.stringify(rates)}, ${source}, NOW())
    `;
		// Cleanup old records
		await sql`
      DELETE FROM rates_cache
      WHERE base_currency = ${base}
      AND id NOT IN (
        SELECT id FROM rates_cache
        WHERE base_currency = ${base}
        ORDER BY fetched_at DESC LIMIT 100
      )
    `;
	} catch (e) {
		console.log("Save rates error:", e.message);
	}
}

// Get latest rates from cache
async function getLatestRates(base = "USD") {
	try {
		const rows = await sql`
      SELECT rates_json, source, fetched_at
      FROM rates_cache
      WHERE base_currency = ${base}
      ORDER BY fetched_at DESC
      LIMIT 1
    `;
		if (rows.length > 0) {
			return {
				rates: rows[0].rates_json,
				source: rows[0].source,
				fetched_at: new Date(rows[0].fetched_at),
			};
		}
	} catch (e) {
		console.log("Get rates error:", e.message);
	}
	return null;
}

// Fetch rates from external APIs
async function fetchRates(base = "USD") {
	// Try primary API
	try {
		const res = await fetch(`https://open.er-api.com/v6/latest/${base}`);
		if (res.ok) {
			const data = await res.json();
			if (data.result === "success") {
				return {
					rates: data.rates,
					source: "open.er-api.com",
					base,
				};
			}
		}
	} catch (e) {
		console.log("Primary API failed:", e.message);
	}

	// Fallback to Frankfurter
	try {
		const res = await fetch(`https://api.frankfurter.app/latest?from=${base}`);
		if (res.ok) {
			const data = await res.json();
			const rates = { ...data.rates, [base]: 1.0 };
			return { rates, source: "frankfurter", base };
		}
	} catch (e) {
		console.log("Frankfurter API failed:", e.message);
	}

	return null;
}

// Routes
app.get("/", (req, res) => {
	res.json({
		status: "ok",
		service: "Currency Exchange Rate API",
		database: "neon-postgres",
	});
});

app.get("/api/rates", async (req, res) => {
	const base = (req.query.base || PIVOT_BASE).toUpperCase();

	const respond = (cached, ageSeconds, freshness, cachedFlag) => {
		const rates = rebase(cached.rates, base);
		if (!rates) {
			return res.status(400).json({ error: `Unsupported base currency: ${base}` });
		}
		return res.json({
			base,
			rates,
			timestamp: cached.fetched_at.toISOString(),
			source: cached.source,
			age_seconds: Math.floor(ageSeconds),
			freshness,
			cached: cachedFlag,
		});
	};

	const cached = await getLatestRates(PIVOT_BASE);

	if (cached) {
		const ageSeconds = (Date.now() - cached.fetched_at.getTime()) / 1000;
		if (ageSeconds < STALE_THRESHOLD) {
			return respond(cached, ageSeconds, "fresh", true);
		}
	}

	const result = await fetchRates(PIVOT_BASE);

	if (result) {
		await saveRates(PIVOT_BASE, result.rates, result.source);
		return respond(
			{
				rates: result.rates,
				source: result.source,
				fetched_at: new Date(),
			},
			0,
			"fresh",
			false,
		);
	}

	if (cached) {
		const ageSeconds = (Date.now() - cached.fetched_at.getTime()) / 1000;
		const freshness =
			ageSeconds < VERY_STALE_THRESHOLD ? "stale" : "very_stale";
		return respond(cached, ageSeconds, freshness, true);
	}

	res.status(503).json({
		error: "Unable to fetch exchange rates. Please try again later.",
	});
});

app.get("/api/health", async (req, res) => {
	let dbStatus = "connected";
	try {
		await sql`SELECT 1`;
	} catch (e) {
		dbStatus = `error: ${e.message}`;
	}

	const cached = await getLatestRates(PIVOT_BASE);
	const cacheAge = cached
		? Math.floor((Date.now() - cached.fetched_at.getTime()) / 1000)
		: null;

	res.json({
		status: "healthy",
		database: dbStatus,
		cache_age_seconds: cacheAge,
		timestamp: new Date().toISOString(),
	});
});

app.get("/api/history", async (req, res) => {
	const base = (req.query.base || PIVOT_BASE).toUpperCase();
	const limit = Math.min(parseInt(req.query.limit) || 50, 100);

	try {
		const rows = await sql`
      SELECT rates_json, source, fetched_at
      FROM rates_cache
      WHERE base_currency = ${PIVOT_BASE}
      ORDER BY fetched_at DESC
      LIMIT ${limit}
    `;

		const history = rows
			.map((row) => {
				const rates = rebase(row.rates_json, base);
				return rates
					? { rates, source: row.source, fetched_at: row.fetched_at }
					: null;
			})
			.filter(Boolean);

		res.json({ base, count: history.length, history });
	} catch (e) {
		res.status(500).json({ error: e.message });
	}
});

// Start server
const PORT = process.env.PORT || 8000;
initDb().then(() => {
	app.listen(PORT, () => {
		console.log(`Server running on port ${PORT}`);
	});
});
