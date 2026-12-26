# CoinMarketCap data for Grok

**Why:** DEX Screener knows only DEX pools. Total volume including centralized exchanges, circulating supply and rank are missing.

**Goal:** One read-only MCP tool, `get_cmc_market`, that finds coins by exactly one of `symbol`, `slug` or `contractAddress`. The key is the Firebase secret `COINMARKETCAP_API_KEY`; it never reaches the browser, the repo or an answer.

**Non-goals:** new pages, storing data on its own, trending lists, historical data.

## Approaches

1. **One tool on `/v3/cryptocurrency/quotes/latest` (picked):** one credit per lookup, two with an address (`/v2/cryptocurrency/info` finds the id). In the free plan.
2. Keyless public access: runs into its rate limit after a few calls.
3. Separate search tool: `symbol` already returns every coin with that symbol.

## Rules

- CoinMarketCap writes 0 for supply and market cap it has not verified. These become `null`. Self-reported figures have their own fields.
- A symbol can match several coins: at most 10, best rank first. Only the contract address identifies a token.
- Errors about key, rate limit and used-up credits say what to do.
