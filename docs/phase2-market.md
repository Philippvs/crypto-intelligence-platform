# Phase 2: Live spot market data

## Tools

| Tool                      | Purpose                                                           |
| ------------------------- | ----------------------------------------------------------------- |
| `get_spot_price`          | Binance public spot ticker (default `XRP` → `XRPUSDT`)            |
| `compare_zones_to_market` | Load analysis zones + live price → below/inside/above + distance  |
| `get_cmc_market`          | CoinMarketCap rank, total volume, market cap and supply           |
| `search_dex_tokens`       | DEX Screener search by name, symbol or address                    |
| `get_dex_token_market`    | DEX Screener price, liquidity and volume for one token on a chain |
| `get_defi_protocol`       | DefiLlama TVL, fees, revenue and DEX volume                       |
| `list_growing_protocols`  | Small projects on DefiLlama whose fees grow                       |
| `list_dex_pools`          | GeckoTerminal trending, new and top pools                         |
| `get_token_profile`       | GeckoTerminal links, trust score and holders                      |
| `get_dex_price_history`   | GeckoTerminal hourly or daily prices                              |
| `get_github_activity`     | GitHub commits, people and releases of a project                  |
| `check_token_security`    | GoPlus contract risks, taxes, owner and holders                   |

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

GeckoTerminal (no API key, about 10 calls per minute, beta): `https://api.geckoterminal.com/api/v2`. [Reference](https://api.geckoterminal.com/docs/index.html).

GitHub: `https://api.github.com`, 60 calls per hour without a key and 5,000 with one. The secret `GITHUB_TOKEN` must exist to deploy; the value `none` means no key. To use a key, create a fine-grained token (public repositories only, no permissions), then:

```bash
firebase functions:secrets:set GITHUB_TOKEN --project cryptointelligenceplatform
firebase deploy --only functions:mcp --project cryptointelligenceplatform
```

[Reference](https://docs.github.com/rest).

CoinMarketCap: `GET https://pro-api.coinmarketcap.com/v3/cryptocurrency/quotes/latest`, plus `/v2/cryptocurrency/info` to find an address. It needs a key ([create one](https://coinmarketcap.com/api/dashboard/api-keys/)), stored as a secret:

```bash
firebase functions:secrets:set COINMARKETCAP_API_KEY --project cryptointelligenceplatform
firebase deploy --only functions:mcp --project cryptointelligenceplatform
```

[Reference](https://coinmarketcap.com/api/documentation/pro-api-reference/cryptocurrency/), [terms](https://coinmarketcap.com/legal/pro-api-terms-commercial/): a product that shows the data must name and link CoinMarketCap.

DefiLlama (free API, no key): `GET https://api.llama.fi/protocols`, `/summary/fees/{slug}` and `/summary/dexs/{slug}`. [Reference](https://api-docs.defillama.com/), [terms](https://defillama.com/terms): personal, non-commercial use only.

GoPlus Security (public API, no key): `GET https://api.gopluslabs.io/api/v1/token_security/{chainId}`, `/solana/token_security` and `/sui/token_security`. [Reference](https://docs.gopluslabs.io/reference/api-overview), [usage guidelines](https://www.gopluslabs.io/en/usage-guidelines): apps for others must say "Powered by GoPlus Security".
