# DEX Screener market data for Grok

Status: approved 2026-12-26

**Why:** Grok has to collect DEX figures by hand. Moonshot Lab uses liquidity and volume to judge whether a budget fits the market, so these figures must be reliable.

**Goal:** Two read-only MCP tools next to the YouTube tool, no API key:

- `search_dex_tokens`: name, symbol or address → tokens with chain, address, price, liquidity, volume and link.
- `get_dex_token_market`: chain and address → price, market cap, FDV, liquidity, 24h volume, buys, sells, age of the oldest pool found, time of the request.

**Non-goals:** paid boosts, ads and profiles; a new page; storing data (Grok saves figures with the existing Moonshot tools, DEX Screener as the source).

## Approaches

1. **Read-only tools, Grok stores the figures (picked):** same path, sources and checks as today.
2. Server writes figures to tokens itself: bypasses run and source rules.
3. Browser calls DEX Screener directly: of no use to Grok.

## Rules

- Only pools in which the token is the base token count: DEX Screener quotes price and market cap for the base token only.
- Price, market cap and FDV come from the pool with the most liquidity. Liquidity, volume, buys and sells are sums.
- DEX Screener returns at most 30 pools. With 30, the sums are a lower bound and `poolsMayBeMissing` is true.
- A missing figure is `null`, never 0. No pool found is a normal answer, not an error.
- An unreachable or unexpected DEX Screener answer is a clear error.
- Names and symbols never identify a token; chain and address do.
