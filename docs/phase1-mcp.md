# Phase 1: Analyst videos + analyses MCP

## Tools (Grok Bot)

| Tool                      | Purpose                                                                  |
| ------------------------- | ------------------------------------------------------------------------ |
| `get_app_info`            | Health / metadata                                                        |
| `fetch_analyst_videos`    | Latest More Crypto videos for a query → Firestore upsert                 |
| `fetch_telegram_messages` | Latest text messages from a Telegram channel you belong to → Firestore   |
| `list_telegram_messages`  | Previously stored Telegram messages for a `channelId` (no live Telegram) |
| `list_analyses`           | Previous analyses for an asset                                           |
| `save_analysis`           | Validate + **append** a new analysis (never overwrite)                   |
| `save_trade_setups`       | Validate + create/update structured setups (revisions on update)         |
| `list_trade_setups`       | List setup heads (default ACTIVE + TRIGGERED)                            |
| `get_spot_price`          | Live Binance spot                                                        |
| `compare_zones_to_market` | Compare saved zones to live spot                                         |

YouTube channel: More Crypto `UCngIhBkikUe6e7tZTjpKK7Q`  
MCP URL: `https://europe-west8-cryptointelligenceplatform.cloudfunctions.net/mcp`  
Auth: `Authorization: Bearer <MCP_BEARER_TOKEN>`

Secrets: `MCP_BEARER_TOKEN`, `YOUTUBE_API_KEY`, `TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, `TELEGRAM_SESSION`

## Telegram User API setup (one-time)

Personal use: your user session reads channels **you already joined**. Do not share the session string.

1. Create an app at [my.telegram.org](https://my.telegram.org) → copy `api_id` and `api_hash`.
2. From `functions/` — two-step login (no interactive TTY needed):

```bash
# Step 1: send code
TELEGRAM_API_ID=12345 TELEGRAM_API_HASH=yourhash TELEGRAM_PHONE=+49… \
  node scripts/telegram-login.mjs

# Step 2: finish with the code from Telegram/SMS
TELEGRAM_API_ID=12345 TELEGRAM_API_HASH=yourhash TELEGRAM_CODE=12345 \
  node scripts/telegram-login.mjs
# if 2FA: also TELEGRAM_2FA_PASSWORD=…
```

3. Store secrets (paste when prompted):

```bash
firebase functions:secrets:set TELEGRAM_API_ID --project cryptointelligenceplatform
firebase functions:secrets:set TELEGRAM_API_HASH --project cryptointelligenceplatform
firebase functions:secrets:set TELEGRAM_SESSION --project cryptointelligenceplatform
firebase deploy --only functions:mcp --project cryptointelligenceplatform
```

4. Grok calls `fetch_telegram_messages` with `channel` =
   - `@username`, or
   - numeric `-100…` id, or
   - display title of a **joined** chat (e.g. `Signals Channel MCO`) — resolved via `getDialogs()` title match.

Firestore: `telegramMessages/{channelId}_{messageId}` (signed-in read; Admin writes).

## Setups desk prompt (Telegram → `/setups`)

The Setups page (`/setups`) reads Firestore `tradeSetups` only — keep chat prose out of the UI.

```text
Using Crypto Intelligence MCP for the Setups desk:
1. fetch_telegram_messages channel "Signals Channel MCO" limit 50
2. list_trade_setups (reuse existing setup ids when updating the same scenario)
3. Extract setups: asset, direction, entryLow/entryHigh, stop?, targets?, confidence, status.
   Multiple scenarios per asset OK (e.g. BTC long + BTC short). Unique id per scenario.
   Incomplete (missing stop/targets) OK; invalid geometry rejected by the server.
   Always set sourceChannel, sourceMessageIds, sourceMessageAt, analyzedAt. note ≤160 chars.
4. save_trade_setups with the batch.
5. Reply ≤5 bullets: in-zone / nearest / incomplete — do not paste the full payload.
```

## Suggested Grok prompt (any asset)

Replace `ASSET` with `XRP`, `BTC`, `ETH`, `SOL`, …  
Replace `TELEGRAM_CHANNEL` with your signals channel (`@name` or `-100…`).

The dashboard shows **every** saved field as readable text. Prefer structured levels over prose. Do not archive video/channel history into `thesis` / `comparison`.

```text
Using Crypto Intelligence MCP for ASSET:

Workflow
1. fetch_analyst_videos query "ASSET" limit 5 (use 8–10 only for an explicit long-term refresh).
2. fetch_telegram_messages channel "TELEGRAM_CHANNEL" limit 20 (signals text; skip if not needed).
3. list_analyses asset "ASSET".
4. Interpret the latest MCO descriptions + Telegram signal texts. Prefer newest stated levels; older clips only for deltas.
5. save_analysis — follow the brevity budget below. Never invent prices.
6. Optionally compare_zones_to_market for ASSET.
7. Reply to me in ≤5 short bullets (bias, horizon, 2–3 key levels, what changed). Do not paste the full payload.

Brevity budget (hard — the UI dumps these fields verbatim)
- summary ≤ 280 chars: bias + one headline call + 1–2 decisive levels.
- thesis ≤ 500 chars: current path only. No date-by-date walkthrough.
- horizon.reason ≤ 200 chars.
- priceZones ≤ 8: only active S/R/targets. Prefer low/high. Short label.
  timeframe only if a chart TF was named (30m|1h|4h|1d|1w|1M); else OMIT the key (never "not specified").
  note ≤ 120 chars or omit if label is enough.
- scenarios ≤ 2 (one bullish, one bearish). title ≤ 80 chars; description ≤ 200 chars; ≤2 conditions each.
- conditions ≤ 3 strings, each ≤ 120 chars. Do not repeat scenario text.
- invalidationLevels ≤ 2, short note.
- comparison.narrative ≤ 400 chars: ONLY deltas vs the previous saved analysis (bias/zones/confirmation).
  Forbidden: re-listing every video/message, every historical Fib, "on 18/20/21 November…".
  If first save: one sentence ("First saved ASSET analysis.") or comparison: null.

Anti-patterns (do not do these — they flood the dashboard)
- Long historiography across five video descriptions
- Duplicating the same level in summary + thesis + conditions + scenario + zone.note
- Padding notes with "not restated on …" / "earlier videos also…"
```

The Cetus dashboard lists tabs from analyses in Firestore (`/?asset=BTC` to pin one).

## save_analysis shape

See `functions/src/domain/analyses/schema.ts` (schemaVersion **2**).

**Required:** `asset`, `analyst`, `sourceVideoIds`, `analyzedAt`, `marketBias`, `summary`, `thesis`, `priceZones`

**Optional:** `horizon`, `scenarios`, `conditions`, `invalidationLevels`, `comparison`

### Horizon (short vs long)

Tag how MCO frames the video — do **not** bury this in `thesis`:

```json
{
  "kind": "short_term" | "long_term" | "mixed",
  "reason": "30m resistance box beside a reworked long-term model floor."
}
```

- **short_term:** 30m / 1h / 4h / micro / first sign of a low / this week's swing
- **long_term:** daily / weekly / monthly / larger-degree waves / cycle / power-law / distant targets
- **mixed:** both appear in the same analysis

Also set `priceZones[].timeframe` when known (`"30m"`, `"4h"`, `"1d"`, `"1w"`, …). **Never** write `"not specified"` — **omit** the `timeframe` key when MCO did not name a chart; put wave/model context in `label` / `note` instead (e.g. `"C-wave"`, `"power-law floor"`). Schema allows `horizon.reason` up to 2000 characters — **keep it ≤200 for the UI**. The dashboard filters the chart by horizon and can infer short/long from zone fields if `horizon` is missing on older docs.

### Price zones (ranges)

Prefer `low` / `high`. A single level can set only `low` (or `low === high`).

```json
{ "kind": "support", "low": 0.795, "high": 0.86 }
{ "kind": "target", "low": 1.66, "high": 2.8 }
```

Legacy `price` / `priceMax` still work.

### Comparison (loose)

```json
{
  "narrative": "Supports unchanged; resistance slightly lower than mid-November."
}
```

`previousAnalysisIds`, `comparedAt`, and `priceZoneChanges` are optional. `comparison` may also be `null`.
