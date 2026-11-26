# Open trade (preview) — design

> **Paper Place / brackets:** superseded for executable Paper placement by
> [`docs/superpowers/specs/2026-11-26-paper-bracket-orders-design.md`](superpowers/specs/2026-11-26-paper-bracket-orders-design.md)
> and plan [`docs/superpowers/plans/2026-11-26-paper-bracket-orders.md`](superpowers/plans/2026-11-26-paper-bracket-orders.md).
> This doc remains the source for the preview plan builder and OKX preview connections.

**Audience:** desk user reviewing a setup before live OKX spot.
**Job:** turn a setup + quote amount into a visible spot order plan. No live trading yet (OKX). Paper execution is specified in the bracket-orders design above.

## Decisions

- Venue: spot only (cash). First live target later: OKX.
- Phase 1: **preview only** — build and show the plan; do not call OKX.
- Exchange list: user can add OKX on `/exchanges` (label only, no API secrets stored).
- Open trade from a setup row: choose exchange → amount (quote, e.g. USDT) → see ladder + stop + take-profits.

## Order plan (long)

Given setup `entryLow`–`entryHigh`, optional `stop`, optional `targets`, quote amount `A`, ladder size `N` (default 3):

1. **Entries:** `N` limit buys at prices evenly spaced from `entryLow` to `entryHigh` (inclusive). Each level spends `A / N` quote → `sz = (A/N) / px` base.
2. **Stop:** use setup `stop` when present. If it equals `entryLow` (or is missing), use `entryLow × 0.99` so the stop clears the lowest buy.
3. **Take-profits:** if `targets` non-empty → limit sells splitting base size evenly across targets.

Short direction: out of scope for preview v1 (spot short needs inventory); UI disables Open trade for shorts.

Incomplete setups (missing stop/targets): still preview entries; warn that SL/TP are missing.

## Non-goals (phase 1)

- Live OKX signing, API keys, passphrase storage
- Futures / margin
- Amending or cancelling real orders

## UI

- Setups desk: **Open trade** per row (long + complete-enough entry band)
- Dialog: exchange select (OKX from user’s exchanges), amount, plan table, “Preview only” badge
- `/exchanges`: list + add OKX form (venue fixed to okx)
