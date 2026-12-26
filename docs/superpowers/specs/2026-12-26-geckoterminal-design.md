# GeckoTerminal in the MCP server

**Why:** DEX Screener, CoinMarketCap and GoPlus check coins that Grok already knows. GeckoTerminal
helps to find unknown ones: trending, new and top pools per chain or over all chains.

**Tools (read-only)**

- `list_dex_pools`: trending, new or top pools with chain and contract address. Pools below
  10,000 USD liquidity are only counted, unless the caller asks for them.
- `get_token_profile`: links, trust score and holders of one token.
- `get_dex_price_history`: hourly or daily prices from the most liquid pool.

**Decisions**

- The public API needs no key but allows only about 10 calls per minute. There are no automatic
  retries, because they would use up the limit faster. The error tells Grok to wait one minute.
- Unknown figures are `null`, never 0. Holder shares that add up to more than 100 % are dropped.
- The API is in beta, so the version is fixed in the `Accept` header and answers are validated.

**Not chosen:** storing results (Grok only needs them during a search) and the paid CoinGecko API
(higher limit, but not needed for a few searches per day).
