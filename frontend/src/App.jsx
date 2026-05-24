import { useCallback, useEffect, useState } from "react";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

// Currency data with flags and timezones
const CURRENCY_DATA = {
  USD: { flag: "🇺🇸", name: "US Dollar", tz: "America/New_York" },
  EUR: { flag: "🇪🇺", name: "Euro", tz: "Europe/Berlin" },
  GBP: { flag: "🇬🇧", name: "British Pound", tz: "Europe/London" },
  JPY: { flag: "🇯🇵", name: "Japanese Yen", tz: "Asia/Tokyo" },
  CAD: { flag: "🇨🇦", name: "Canadian Dollar", tz: "America/Toronto" },
  AUD: { flag: "🇦🇺", name: "Australian Dollar", tz: "Australia/Sydney" },
  CHF: { flag: "🇨🇭", name: "Swiss Franc", tz: "Europe/Zurich" },
  CNY: { flag: "🇨🇳", name: "Chinese Yuan", tz: "Asia/Shanghai" },
  INR: { flag: "🇮🇳", name: "Indian Rupee", tz: "Asia/Kolkata" },
  MXN: { flag: "🇲🇽", name: "Mexican Peso", tz: "America/Mexico_City" },
  BRL: { flag: "🇧🇷", name: "Brazilian Real", tz: "America/Sao_Paulo" },
  KRW: { flag: "🇰🇷", name: "South Korean Won", tz: "Asia/Seoul" },
  SGD: { flag: "🇸🇬", name: "Singapore Dollar", tz: "Asia/Singapore" },
  HKD: { flag: "🇭🇰", name: "Hong Kong Dollar", tz: "Asia/Hong_Kong" },
  NOK: { flag: "🇳🇴", name: "Norwegian Krone", tz: "Europe/Oslo" },
  SEK: { flag: "🇸🇪", name: "Swedish Krona", tz: "Europe/Stockholm" },
  DKK: { flag: "🇩🇰", name: "Danish Krone", tz: "Europe/Copenhagen" },
  NZD: { flag: "🇳🇿", name: "New Zealand Dollar", tz: "Pacific/Auckland" },
  ZAR: { flag: "🇿🇦", name: "South African Rand", tz: "Africa/Johannesburg" },
  RUB: { flag: "🇷🇺", name: "Russian Ruble", tz: "Europe/Moscow" },
  TRY: { flag: "🇹🇷", name: "Turkish Lira", tz: "Europe/Istanbul" },
  PLN: { flag: "🇵🇱", name: "Polish Zloty", tz: "Europe/Warsaw" },
  THB: { flag: "🇹🇭", name: "Thai Baht", tz: "Asia/Bangkok" },
  IDR: { flag: "🇮🇩", name: "Indonesian Rupiah", tz: "Asia/Jakarta" },
  MYR: { flag: "🇲🇾", name: "Malaysian Ringgit", tz: "Asia/Kuala_Lumpur" },
  PHP: { flag: "🇵🇭", name: "Philippine Peso", tz: "Asia/Manila" },
  CZK: { flag: "🇨🇿", name: "Czech Koruna", tz: "Europe/Prague" },
  ILS: { flag: "🇮🇱", name: "Israeli Shekel", tz: "Asia/Jerusalem" },
  AED: { flag: "🇦🇪", name: "UAE Dirham", tz: "Asia/Dubai" },
  SAR: { flag: "🇸🇦", name: "Saudi Riyal", tz: "Asia/Riyadh" },
};

// Get user's local timezone
const getLocalTimezone = () => {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
};

// Format time in a specific timezone
const formatTimeInTz = (date, tz) => {
  return date.toLocaleTimeString("en-US", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
};

// Get short timezone name
const getShortTzName = (date, tz) => {
  return date
    .toLocaleTimeString("en-US", {
      timeZone: tz,
      timeZoneName: "short",
    })
    .split(" ")
    .pop();
};

const POPULAR_CURRENCIES = [
  "EUR",
  "GBP",
  "JPY",
  "CAD",
  "AUD",
  "CHF",
  "CNY",
  "INR",
];
const BASE_CURRENCY_OPTIONS = [
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "CAD",
  "AUD",
  "CHF",
  "CNY",
  "INR",
];

// Dev mode simulation states
const DEV_MODES = {
  premium: {
    label: "Premium User",
    description: "Live real-time data on refresh",
  },
  free: { label: "Free User", description: "Cached data, up to 20s old" },
  free_stale: {
    label: "Free User (Stale)",
    description: "Missed refresh cycles, 30s-2m old",
  },
  free_very_stale: {
    label: "Free User (Very Stale)",
    description: "Multiple refresh failures, >2m old",
  },
  budget_exhausted: {
    label: "$5 Budget Exhausted",
    description: "Daily budget used, fallback to free APIs",
  },
  api_error: {
    label: "API Error",
    description: "All APIs failing, showing cached data",
  },
  total_failure: {
    label: "Total Failure",
    description: "No data available at all",
  },
};

// Icons
const RefreshIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <title>Refresh</title>
    <path d="M14 8A6 6 0 1 1 4 3.5" />
    <path d="M14 3v5h-5" />
  </svg>
);

const ChevronIcon = () => (
  <svg
    className="expand-icon"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <title>Expand</title>
    <path d="M6 8l4 4 4-4" />
  </svg>
);

const SparkleIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
    <title>Premium</title>
    <path d="M8 0l1.5 4.5L14 6l-4.5 1.5L8 12l-1.5-4.5L2 6l4.5-1.5L8 0z" />
  </svg>
);

const SearchIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <title>Search</title>
    <circle cx="7" cy="7" r="5" />
    <path d="M14 14l-3.5-3.5" />
  </svg>
);

function App() {
  const [rates, setRates] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [freshness, setFreshness] = useState("fresh");
  const [source, setSource] = useState(null);
  const [tier, setTier] = useState("free");
  const [baseCurrency, setBaseCurrency] = useState("USD");
  const [viewedCurrencies, setViewedCurrencies] = useState(
    new Set(POPULAR_CURRENCIES),
  );
  const [expandedAll, setExpandedAll] = useState(false);
  const [ageSeconds, setAgeSeconds] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");

  // Dev mode state
  const [devMode, setDevMode] = useState("free");
  const [showDevPanel, setShowDevPanel] = useState(false);
  const [devMeta, setDevMeta] = useState(null);

  // Apply dev mode overrides to response data
  const applyDevModeOverrides = useCallback(
    (data) => {
      const now = new Date();

      switch (devMode) {
        case "premium":
          // Premium user: live real-time data
          return {
            ...data,
            tier: "premium",
            freshness: "fresh",
            source: "premium",
            age_seconds: 0,
            timestamp: now.toISOString(),
            _meta: {
              strategy: "live",
              note: "Premium user - live real-time data",
            },
          };

        case "free": {
          // Free user: cached data up to 20 seconds old
          const freeAge = Math.floor(Math.random() * 20);
          return {
            ...data,
            tier: "free",
            freshness: "fresh",
            source: "cache",
            age_seconds: freeAge,
            timestamp: new Date(now - freeAge * 1000).toISOString(),
            _meta: {
              refresh_interval: 20,
              strategy: "proactive_refresh",
              note: "Free user - cached data refreshed every 20s",
            },
          };
        }

        case "free_stale":
          // Free user: missed refresh cycles (30s - 2min old)
          return {
            ...data,
            tier: "free",
            freshness: "stale",
            source: "cache",
            age_seconds: 45,
            timestamp: new Date(now - 45000).toISOString(),
            _meta: {
              refresh_interval: 20,
              strategy: "proactive_refresh",
              note: "Refresh cycle delayed - temporary",
            },
          };

        case "free_very_stale":
          // Free user: multiple refresh failures (> 2 min old)
          return {
            ...data,
            tier: "free",
            freshness: "very_stale",
            source: "cache",
            age_seconds: 180,
            timestamp: new Date(now - 180000).toISOString(),
            _meta: {
              refresh_interval: 20,
              strategy: "proactive_refresh",
              note: "Multiple refresh failures",
              api_issues: true,
            },
          };

        case "budget_exhausted":
          // $5 daily budget exhausted, falling back to free APIs
          return {
            ...data,
            tier: "free",
            freshness: "stale",
            source: "free-api",
            age_seconds: 300,
            timestamp: new Date(now - 300000).toISOString(),
            _meta: {
              refresh_interval: 300,
              quota_exhausted: true,
              note: "Daily budget exhausted, using free APIs",
            },
          };

        case "api_error":
          // All APIs failing, showing old cached data
          return {
            ...data,
            tier: "free",
            freshness: "very_stale",
            source: "cache",
            age_seconds: 3600,
            timestamp: new Date(now - 3600000).toISOString(),
            _meta: {
              api_error: true,
              note: "All APIs down - showing cached data",
            },
          };

        case "total_failure":
          return null;

        default:
          return data;
      }
    },
    [devMode],
  );

  const fetchRates = useCallback(
    async (isManualRefresh = false) => {
      try {
        setLoading(true);
        setError(null);

        if (devMode === "total_failure") {
          throw new Error(
            "All APIs are currently unavailable. Please try again later.",
          );
        }

        const params = new URLSearchParams({
          base: baseCurrency,
          currencies: Array.from(viewedCurrencies).join(","),
          manual_refresh: isManualRefresh,
        });

        const response = await fetch(`${API_URL}/api/rates?${params}`);

        if (!response.ok) {
          throw new Error("Failed to fetch rates");
        }

        let data = await response.json();
        data = applyDevModeOverrides(data);

        if (!data) {
          throw new Error(
            "All APIs are currently unavailable. Please try again later.",
          );
        }

        setRates(data.rates);
        setLastUpdate(new Date(data.timestamp));
        setFreshness(data.freshness);
        setSource(data.source);
        setTier(data.tier || "free");
        setDevMeta(data._meta || null);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [applyDevModeOverrides, baseCurrency, devMode, viewedCurrencies],
  );

  useEffect(() => {
    fetchRates();
  }, [fetchRates]);

  // Schedule next fetch so it lands ~5s after the backend's 20s cache expires.
  useEffect(() => {
    if (!lastUpdate) return;
    const ageMs = Date.now() - lastUpdate.getTime();
    const delayMs = Math.max(1000, 25000 - ageMs);
    const id = setTimeout(() => fetchRates(false), delayMs);
    return () => clearTimeout(id);
  }, [lastUpdate, fetchRates]);

  useEffect(() => {
    if (!lastUpdate) return;
    const tick = () =>
      setAgeSeconds(Math.floor((Date.now() - lastUpdate.getTime()) / 1000));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lastUpdate]);

  const handleManualRefresh = () => {
    fetchRates(true);
  };

  const handleBaseCurrencyChange = (e) => {
    setBaseCurrency(e.target.value);
  };

  const handleCurrencyClick = (currency) => {
    setViewedCurrencies((prev) => new Set([...prev, currency]));
  };

  const handleDevModeChange = (mode) => {
    setDevMode(mode);
  };

  const getFreshnessDisplay = () => {
    if (!lastUpdate) return null;

    const ageMinutes = Math.floor((Date.now() - lastUpdate) / 60000);

    if (tier === "premium") {
      if (freshness === "fresh") {
        return { text: "Real-time", className: "badge-premium" };
      }
    }

    switch (freshness) {
      case "fresh":
        return { text: "Live", className: "badge-live" };
      case "stale":
        return { text: `${ageMinutes}m ago`, className: "badge-stale" };
      case "very_stale":
        return { text: "Outdated", className: "badge-very-stale" };
      default:
        return { text: "Live", className: "badge-live" };
    }
  };

  const formatRate = (rate) => {
    if (rate >= 1000) return rate.toFixed(2);
    if (rate >= 100) return rate.toFixed(3);
    if (rate >= 1) return rate.toFixed(4);
    return rate.toFixed(6);
  };

  const getSourceDisplay = () => {
    if (tier === "premium") return "Premium Data Feed";
    switch (source) {
      case "exchangerate-api":
        return "ExchangeRate-API";
      case "frankfurter":
        return "Frankfurter (ECB)";
      case "cache":
        return "Cached Data";
      default:
        return source;
    }
  };

  const getDisplayCurrencies = () => {
    return POPULAR_CURRENCIES.filter((c) => c !== baseCurrency);
  };

  const getAllCurrencies = () => {
    if (!rates) return [];
    return Object.entries(rates)
      .filter(
        ([code]) => code !== baseCurrency && !POPULAR_CURRENCIES.includes(code),
      )
      .sort(([a], [b]) => a.localeCompare(b));
  };

  const getSearchResults = () => {
    if (!rates) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return Object.entries(rates)
      .filter(([code]) => code !== baseCurrency)
      .filter(([code]) => {
        const name = CURRENCY_DATA[code]?.name ?? "";
        return (
          code.toLowerCase().includes(q) || name.toLowerCase().includes(q)
        );
      })
      .sort(([a], [b]) => a.localeCompare(b));
  };

  const isSearching = searchQuery.trim().length > 0;
  const searchResults = isSearching ? getSearchResults() : [];

  const freshnessDisplay = getFreshnessDisplay();

  return (
    <div className="app">
      {/* Navigation */}
      <nav className="nav">
        <div className="nav-inner">
          <div className="nav-brand">
            <div className="nav-logo">X</div>
            <span className="nav-title">XChange</span>
          </div>

          <div className="nav-actions">
            <div className="nav-status">
              {freshnessDisplay && (
                <span className={`badge ${freshnessDisplay.className}`}>
                  {freshnessDisplay.text}
                </span>
              )}
              {tier === "premium" && (
                <span className="badge badge-priority">Priority</span>
              )}
            </div>

            <button
              type="button"
              className={`btn btn-secondary btn-refresh ${loading ? "loading" : ""}`}
              onClick={handleManualRefresh}
              disabled={loading}
            >
              <span className="btn-text">
                <RefreshIcon />
                Refresh
              </span>
              <span className="spinner">
                <div
                  className="loading-spinner"
                  style={{ width: 16, height: 16, borderWidth: 2 }}
                />
              </span>
            </button>
          </div>
        </div>
      </nav>

      <main className="main">
        {/* Hero Section */}
        <section className="hero">
          <div className="hero-eyebrow">
            <SparkleIcon />
            <span>Real-time exchange rates</span>
          </div>
          <h1 className="hero-title">Currency Exchange Rates</h1>
          <p className="hero-subtitle">
            Track live rates for 150+ currencies. Professional-grade data for
            informed decisions.
          </p>
        </section>

        {/* Banners */}
        {devMeta?.quota_exhausted && (
          <div className="banner banner-info">
            <div className="banner-content">
              <div className="banner-title">Daily Premium Quota Reached</div>
              <div className="banner-text">
                Showing standard rates. Premium access resets at midnight UTC.
              </div>
            </div>
          </div>
        )}

        {devMeta?.api_error && (
          <div className="banner banner-warning">
            <div className="banner-content">
              <div className="banner-title">
                Live Rates Temporarily Unavailable
              </div>
              <div className="banner-text">
                Showing cached data. We're working to restore live access.
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="banner banner-error">
            <div className="banner-content">
              <div className="banner-title">Connection Error</div>
              <div className="banner-text">{error}</div>
            </div>
            <button type="button" className="btn" onClick={handleManualRefresh}>
              Retry
            </button>
          </div>
        )}

        {/* Controls */}
        <div className="controls">
          <div className="controls-left">
            <div className="base-selector">
              <span className="base-label">Base Currency</span>
              <select
                className="base-select"
                value={baseCurrency}
                onChange={handleBaseCurrencyChange}
              >
                {BASE_CURRENCY_OPTIONS.map((currency) => (
                  <option key={currency} value={currency}>
                    {CURRENCY_DATA[currency]?.flag} {currency}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="controls-right">
            {lastUpdate && (
              <div className="time-display">
                <div className="time-local">
                  <span className="time-label">Last updated:</span>
                  <span className="time-value">
                    {formatTimeInTz(lastUpdate, getLocalTimezone())}{" "}
                    {getShortTzName(lastUpdate, getLocalTimezone())} (
                    {ageSeconds}s ago)
                  </span>
                </div>
                {CURRENCY_DATA[baseCurrency]?.tz &&
                  getLocalTimezone() !== CURRENCY_DATA[baseCurrency].tz && (
                    <div className="time-base">
                      <span className="time-label">{baseCurrency}:</span>
                      <span className="time-value">
                        {formatTimeInTz(
                          lastUpdate,
                          CURRENCY_DATA[baseCurrency].tz,
                        )}{" "}
                        {getShortTzName(
                          lastUpdate,
                          CURRENCY_DATA[baseCurrency].tz,
                        )}
                      </span>
                    </div>
                  )}
              </div>
            )}
          </div>
        </div>

        {/* Loading State */}
        {loading && !rates && (
          <div className="loading-container">
            <div className="loading-spinner"></div>
            <p className="loading-text">Fetching exchange rates...</p>
          </div>
        )}

        {/* Rates Display */}
        {rates && (
          <>
            {/* Search */}
            <div className="search-bar">
              <span className="search-icon">
                <SearchIcon />
              </span>
              <input
                type="text"
                className="search-input"
                placeholder="Search currencies (e.g. JPY, yen, dollar)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search currencies"
              />
              {isSearching && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>

            {isSearching ? (
              <section className="rates-section">
                <div className="section-header">
                  <h2 className="section-title">Search Results</h2>
                  <span className="section-count">
                    {searchResults.length}{" "}
                    {searchResults.length === 1 ? "match" : "matches"}
                  </span>
                </div>

                {searchResults.length > 0 ? (
                  <div className="rates-grid">
                    {searchResults.map(([code, rate]) => (
                      <button
                        type="button"
                        key={code}
                        className="rate-card"
                        onClick={() => handleCurrencyClick(code)}
                      >
                        <div className="rate-card-header">
                          <span className="currency-code">{code}</span>
                          <span className="currency-flag">
                            {CURRENCY_DATA[code]?.flag || "🏳️"}
                          </span>
                        </div>
                        <div className="rate-value">{formatRate(rate)}</div>
                        <div className="rate-label">
                          {CURRENCY_DATA[code]?.name || code}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="search-empty">
                    No currencies match &ldquo;{searchQuery.trim()}&rdquo;
                  </div>
                )}
              </section>
            ) : (
              <>
            {/* Popular Currencies */}
            <section className="rates-section">
              <div className="section-header">
                <h2 className="section-title">Popular Currencies</h2>
                <span className="section-count">
                  {getDisplayCurrencies().length} pairs
                </span>
              </div>

              <div className="rates-grid">
                {getDisplayCurrencies().map(
                  (currency) =>
                    rates[currency] && (
                      <button
                        type="button"
                        key={currency}
                        className="rate-card"
                        onClick={() => handleCurrencyClick(currency)}
                      >
                        <div className="rate-card-header">
                          <span className="currency-code">{currency}</span>
                          <span className="currency-flag">
                            {CURRENCY_DATA[currency]?.flag || "🏳️"}
                          </span>
                        </div>
                        <div className="rate-value">
                          {formatRate(rates[currency])}
                        </div>
                        <div className="rate-label">
                          {CURRENCY_DATA[currency]?.name || currency}
                        </div>
                      </button>
                    ),
                )}
              </div>
            </section>

            {/* All Currencies */}
            {getAllCurrencies().length > 0 && (
              <details
                className="expand-section"
                open={expandedAll}
                onToggle={(e) => setExpandedAll(e.target.open)}
              >
                <summary className="expand-trigger">
                  <span className="expand-label">
                    All Currencies
                    <span className="section-count">
                      {getAllCurrencies().length} more
                    </span>
                  </span>
                  <ChevronIcon />
                </summary>
                <div className="expand-content">
                  <div className="rates-grid">
                    {getAllCurrencies().map(([code, rate]) => (
                      <button
                        type="button"
                        key={code}
                        className="rate-card small"
                        onClick={() => handleCurrencyClick(code)}
                      >
                        <div className="rate-card-header">
                          <span className="currency-code">{code}</span>
                          <span className="currency-flag">
                            {CURRENCY_DATA[code]?.flag || "🏳️"}
                          </span>
                        </div>
                        <div className="rate-value">{formatRate(rate)}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </details>
            )}
              </>
            )}

            {/* Source Info */}
            {source && (
              <p className="source-info">
                <span>Data source</span>
                <span className="source-dot"></span>
                <span>{getSourceDisplay()}</span>
              </p>
            )}
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="footer">
        <div className="footer-inner">
          <div className="footer-cta">
            <h3 className="footer-title">Need Real-Time Data?</h3>
            <p className="footer-text">
              Upgrade to Premium for guaranteed real-time rates, priority API
              access, and historical data.
            </p>
            <a href="/pricing" className="footer-btn">
              <SparkleIcon />
              Upgrade to Premium — $9/mo
            </a>
          </div>
          <p className="footer-meta">
            XChange © 2026 • Free tier rates updated periodically
          </p>
        </div>
      </footer>

      {/* Dev Mode Toggle */}
      <button
        type="button"
        className={`dev-toggle-btn ${devMode !== "free" ? "active" : ""}`}
        onClick={() => setShowDevPanel(!showDevPanel)}
      >
        {devMode !== "free" ? "⚡ DEV" : "DEV"}
      </button>

      {/* Dev Mode Panel */}
      {showDevPanel && (
        <div className="dev-panel">
          <div className="dev-panel-header">
            <h3>Dev Mode — UI States</h3>
            <button type="button" onClick={() => setShowDevPanel(false)}>
              Close
            </button>
          </div>

          <div className="dev-panel-content">
            <p className="dev-panel-description">
              Simulate different user states to preview UI variations
            </p>

            <div className="dev-mode-options">
              {Object.entries(DEV_MODES).map(
                ([key, { label, description }]) => (
                  <label
                    key={key}
                    className={`dev-mode-option ${devMode === key ? "active" : ""}`}
                  >
                    <input
                      type="radio"
                      name="devMode"
                      value={key}
                      checked={devMode === key}
                      onChange={() => handleDevModeChange(key)}
                    />
                    <div className="dev-mode-info">
                      <span className="dev-mode-label">{label}</span>
                      <span className="dev-mode-desc">{description}</span>
                    </div>
                  </label>
                ),
              )}
            </div>

            {devMeta && (
              <div className="dev-meta-info">
                <h4>Simulated Meta</h4>
                <pre>{JSON.stringify(devMeta, null, 2)}</pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
