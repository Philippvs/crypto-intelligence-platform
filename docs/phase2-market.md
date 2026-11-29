# Phase 2: Live spot market data

## Tools

| Tool                      | Purpose                                                          |
| ------------------------- | ---------------------------------------------------------------- |
| `get_spot_price`          | Binance public spot ticker (default `XRP` → `XRPUSDT`)           |
| `compare_zones_to_market` | Load analysis zones + live price → below/inside/above + distance |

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
