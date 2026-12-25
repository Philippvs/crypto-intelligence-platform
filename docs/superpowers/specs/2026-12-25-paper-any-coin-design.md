# Paper trading for any coin — design

**Why:** New coins had to be enabled by hand before a trade could be placed, and a coin without
candles could be traded although its orders would never fill.

## Decisions

- **No allowlist:** any coin can be traded. A traded pair is remembered in `allowedPairs`, which now
  only feeds the suggestions and the list in Settings.
- **Check before placing:** a buy or bracket is only created when recent 15m candles can be loaded.
  Otherwise nothing is stored and the reason is shown.
- **Second source:** OKX is used when Binance does not list the pair, has no candle from the last
  24 h (delisted pairs keep their last price), or is unreachable. The source is chosen once per pair
  and request.
- **Retries:** requests time out after 8 s and are retried twice on temporary failures.
- **Refresh:** a coin that no exchange trades any more is a warning; other coins still refresh.

## Approaches

| Approach                                  | Trade-off                                       | Decision   |
| ----------------------------------------- | ----------------------------------------------- | ---------- |
| Drop the allowlist, check data on placing | One extra request per placed trade              | **Chosen** |
| Keep the allowlist, add coins on demand   | Extra step without benefit for simulated trades | Rejected   |
| Binance only, reject everything else      | Simpler, but coins listed only on OKX are lost  | Rejected   |
