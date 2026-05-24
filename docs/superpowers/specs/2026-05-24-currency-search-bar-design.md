# Currency Search Bar — Design

**Date:** 2026-05-24
**Scope:** Frontend only (`frontend/src/App.jsx`, `frontend/src/App.css`)

## Goal

Add a search bar to the XChange UI that lets users filter the displayed currency rates by typing a code (e.g. `JPY`) or a name (e.g. `yen`, `dollar`). When the user is searching, the existing Popular / All split collapses into one unified result list.

## User-facing behavior

- A single text input sits between the existing controls row and the rates section. Full-width on mobile, ~360px on desktop.
- The input shows a search icon on the left and, when non-empty, a clear (×) button on the right that resets the query.
- Matching is case-insensitive and substring-based against:
  - the currency `code` (`JPY`)
  - the currency `name` from `CURRENCY_DATA` (`Japanese Yen`)
- The base currency is always excluded from results (matching current behavior).

### Rendering modes

- **Empty query:** existing UI is unchanged. Popular Currencies grid renders, followed by the collapsible "All Currencies" section.
- **Non-empty query:** Popular and All sections are hidden. A single "Search Results" section renders in their place, using the same `rate-card` styling. Currencies are sorted alphabetically by code. The section header shows a result count (e.g. `3 matches`).
- **No matches:** the results grid is replaced by a centered empty-state message: `No currencies match "<query>"`.

## Implementation

### State

Add one piece of state to `App`:

```js
const [searchQuery, setSearchQuery] = useState("");
```

### Filtering

A derived helper, computed inline in render or as a small function:

```js
const getSearchResults = () => {
  if (!rates) return [];
  const q = searchQuery.trim().toLowerCase();
  if (!q) return [];
  return Object.entries(rates)
    .filter(([code]) => code !== baseCurrency)
    .filter(([code]) => {
      const name = CURRENCY_DATA[code]?.name ?? "";
      return code.toLowerCase().includes(q) || name.toLowerCase().includes(q);
    })
    .sort(([a], [b]) => a.localeCompare(b));
};
```

### Rendering

Inside the `rates && (...)` block:

- If `searchQuery.trim()` is non-empty → render only the Search Results section (or the empty-state message).
- Otherwise → render Popular Currencies and the All Currencies `<details>` block as today.

The search input itself renders unconditionally (whenever `rates` is loaded), above the rates sections.

### Styling

- Reuse existing CSS tokens. Add a `.search-bar` block matching the visual weight of `.base-select`.
- Search icon: inline SVG component alongside the existing `RefreshIcon`, `ChevronIcon`, `SparkleIcon`.
- Clear button: small button positioned at the right of the input; only rendered when `searchQuery` is non-empty.

## Out of scope

- Fuzzy matching, typo tolerance, or scoring.
- Keyboard navigation through results.
- URL persistence of the query.
- Persisting search across reloads.
- Adding searched currencies to `viewedCurrencies` automatically (clicking a result card continues to call the existing `handleCurrencyClick`).
- Backend changes — the existing `/api/rates` response already returns all rates needed.

## Testing

Manual verification in the running dev server:

- Empty query renders Popular + All as before.
- Typing `jpy`, `JPY`, `yen`, `Japanese` each surface JPY.
- Typing `dollar` surfaces USD/CAD/AUD/etc. (excluding the active base).
- Switching base currency while a query is active updates the results.
- Clear button empties the input and restores Popular + All view.
- Query with no matches shows the empty-state message.
