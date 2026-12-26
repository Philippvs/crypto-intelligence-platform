# Phase 2: Live spot market data

## Tools

| Tool                      | Purpose                                                           |
| ------------------------- | ----------------------------------------------------------------- |
| `get_spot_price`          | Binance public spot ticker (default `XRP` → `XRPUSDT`)            |
| `compare_zones_to_market` | Load analysis zones + live price → below/inside/above + distance  |
| `search_dex_tokens`       | DEX Screener search by name, symbol or address                    |
| `get_dex_token_market`    | DEX Screener price, liquidity and volume for one token on a chain |

Optional `persist: true` appends a document to `marketSnapshots` (never overwrites).

No API key required for Binance public ticker. `USD` quote is mapped to `USDT` pairs.

## Suggested Grok flow

```text
1. list_analyses asset XRP
2. compare_zones_to_market asset XRP analysisId <id>
3. Interpret only the meaning — do not recalculate distances
```

## Source

Binance: `GET https://api.binance.com/api/v3/ticker/price?symbol=XRPUSDT`

DEX Screener (no API key, at most 30 pools per answer): `GET https://api.dexscreener.com/latest/dex/search?q=…` and `GET https://api.dexscreener.com/token-pairs/v1/{chain}/{address}`. [Reference](https://docs.dexscreener.com/api/reference), [terms](https://docs.dexscreener.com/api/api-terms-and-conditions).
