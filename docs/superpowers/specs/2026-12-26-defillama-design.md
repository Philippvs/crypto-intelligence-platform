# DefiLlama data for Grok

**Why:** Price and volume do not show whether a project is used. TVL, fees and revenue do.

**Goal:** One read-only MCP tool, `get_defi_protocol`, that finds a project by exactly one of `contractAddress` or `name` (name or DefiLlama slug) and returns TVL, fees, revenue, token holder revenue and DEX volume. Free API, no key.

**Non-goals:** Pro data (unlocks, raises, treasuries, users), yields, historical charts, storing data on its own, new pages.

## Approaches

1. **`/protocols` plus the summary endpoints (picked):** one list to search, small answers.
2. `/protocol/{slug}`: up to 10 MB per project because of its history.
3. DefiLlama Pro: 300 USD a month.

## Rules

- Versions of one project (Aave V2, V3, …) count as one project; TVL is their sum.
- A figure DefiLlama does not track is `null`. A figure that could not be loaded is also named in `failedMetrics`.
- Only an exact name matches. Similar names are suggestions, never the answer.
- The protocol list is kept in memory for 10 minutes; `asOf` is the time it was loaded.
