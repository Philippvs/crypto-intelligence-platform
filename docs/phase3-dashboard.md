# Phase 3: Crypto intelligence workspace

Coin detail desk combining market analysis, AI intelligence, and portfolio decision support.

## Local against production data

```bash
pnpm build && pnpm preview
# or: pnpm dev   # without VITE_USE_FIREBASE_EMULATORS
```

Do **not** use `pnpm dev:local` if you want live Firestore analyses.

## Auth

Sign in with Email/Password on `cryptointelligenceplatform`. Reads require `request.auth != null`.

## URL

| Param      | Default         | Meaning                                             |
| ---------- | --------------- | --------------------------------------------------- |
| `asset`    | newest analyzed | Coin symbol from Firestore analyses                 |
| `interval` | `1d`            | Candle timeframe (`4h` / `1d` / `1w` / `1M`)        |
| `range`    | `6M`            | Visible history (`1M` / `3M` / `6M` / `1Y` / `ALL`) |

## Available vs unavailable

**Available now:** spot + 24h ticker, OHLC/volume series, multi-TF trend snapshot, nearest S/R on chart, AI thesis/scenarios/comparison when Grok saved them, analysis history.

**Unavailable (shown explicitly):** portfolio holdings, target allocation, open orders, what-if simulation, zoom/pan chart library.

## Backend

Callable `getMarketOverview` accepts `asset`, optional `analysisId`, `interval`, `range`.
