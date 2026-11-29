# Paper protection hardening — design

**Audience:** desk user reviewing Paper brackets; engineers extending the existing Paper OCO engine.  
**Job:** strengthen fill accounting, explicit protection status, allocation invariants, and reconciliation on the **existing** Paper bracket lifecycle — without live OKX, CCXT, credentials, or autonomous trading.

Extends `docs/superpowers/specs/2026-11-26-paper-bracket-orders-design.md`. Does not replace it.

OKX preview notes: `docs/superpowers/research/2026-11-26-okx-spot-preview-and-oco-notes.md`  
Full OKX Spot OCO research: `docs/superpowers/research/2026-11-26-okx-spot-oco-capabilities.md`.

## Intent and why

Paper already activates exits only after entry fills and uses a shared OCO pool. Gaps remain: protection success is implied by order status rather than an explicit lifecycle; fill accounting fields are incomplete for restart/reconcile narratives; TP allocation rounding and unprotected residue are not first-class; client schemas omit some server fields (`activationLots`). Hardening makes protection **observable, idempotent, and recoverable** while preserving Place + Refresh as the only execution triggers.

## Goals

- Persist explicit fill/protection accounting on each bracket (decimal strings).
- Derive and persist a `protectionStatus` that never reports `PROTECTED` when unprotected residue remains.
- Keep shared OCO pool semantics (one remaining position, one SL, N TPs).
- Make refresh / activate / reconcile safely repeatable (no duplicate protection).
- Support repeated partial take-profit fills with exit fill-id idempotency.
- Extend existing Paper tests for partial/incremental fills, OCO, duplicates, rounding, failures.
- Document OKX as preview-only and list unverified live capabilities.

## Non-goals

- Live OKX / CCXT / API keys / signing / real order placement.
- Autonomous cron or bot execution (Place and Refresh stay user-initiated).
- Replacing the bracket domain with a second order-management architecture.
- Changing Paper’s 15m CONSERVATIVE candle model or fee model.
- Four independent live-style OCO pairs (Paper keeps one shared pool).
- True intrabar partial fills of a single entry limit inside one candle (see builder call).

## Anti-goals

- Claiming Paper OCO equals OKX Spot OCO.
- Silently marking protection successful when working exits do not cover remaining acquired base.
- Double-counting SL + TP quantities into `protectedBase`.
- Treating `processedFilledBase` as proof that protection succeeded.
- Double-protecting the same fill across refreshes or restarts.
- Fire-and-forget OPEN sells before entry fills (already forbidden; must stay forbidden).

## Approaches

| Approach                                                                                                     | Trade-off                                | Decision   |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------- | ---------- |
| **A. Additive hardening** — extend `PaperBracket` + pure derive/reconcile helpers; keep activate/OCO/refresh | Least risk; reuses proven engine         | **Chosen** |
| B. New fill-ledger / protection microservice beside brackets                                                 | Second architecture; violates constraint | Rejected   |
| C. Live OKX adapter + real OCO pairs                                                                         | Security/non-goal; user rejected         | Rejected   |

## Constraints

- Layers unchanged; callables remain auth-scoped Admin writes.
- Decimal-safe math via existing `money.ts` (`decimal.js`); no float accounting.
- No new npm dependencies.
- Client `paperTradingSchemas` must stay parse-compatible with server docs (additive fields).
- Existing A1–A8 acceptance behavior from the bracket design remains valid.
- Paper Trading only; OKX remains preview-only.

## Domain — accounting

Keep existing fields. Add explicit ledger fields on `PaperBracket`:

```ts
// existing
plannedTotalBase: string  // requested / planned entry base
filledBase: string        // cumulative acquired base from entry fills
exitedBase: string        // cumulative sold base from exits (actual executed qty)

// additive
processedFilledBase: string       // fills already run through allocation logic (NOT success)
processedEntryFillIds: string[]   // entry fill ids already accounted+allocated
processedExitFillIds: string[]    // exit fill ids already applied to exitedBase / OCO
protectedBase: string             // see precise definition below
unprotectedBase: string           // remainingBase - protectedBase
protectionStatus: PaperBracketProtectionStatus
protectionFailureReason: string | null   // current unresolved failure, or null
protectionFailureHistory: Array<{        // audit; never discarded on status change
  reason: string
  at: string
  remainingBase: string
}>
```

### Precise definition of `protectedBase`

`protectedBase` is the remaining acquired BTC for which the **complete exit strategy is operationally covered** by valid working exit orders.

It is **not** the sum of SL quantity + TP quantities.

In the shared OCO pool, stop-loss and take-profit allocations cover the **same** underlying remaining position:

| Metric                               |    Example BTC |
| ------------------------------------ | -------------: |
| filledBase                           |     0.00100000 |
| exitedBase                           |     0.00025000 |
| remainingBase                        |     0.00075000 |
| SL coverage                          |     0.00075000 |
| TP coverage (sum of TP working legs) |     0.00075000 |
| **protectedBase**                    | **0.00075000** |
| unprotectedBase                      |              0 |

Fully protected only when **all** of:

1. Stop-loss working coverage ≥ `remainingBase` (typically equal).
2. Take-profit working allocations sum to `remainingBase` (shared pool; reduce-only legs).
3. All required exit orders exist in valid working states (`OPEN`, or `CONDITIONAL` only when `remainingBase == 0`).
4. No unresolved `protectionFailureReason`.

If either side is incomplete, `protectedBase = min(slCover, tpCover)` after clamping each to `[0, remainingBase]` only when that side’s orders are valid; otherwise treat missing/invalid side as cover `0`. Then `unprotectedBase = remainingBase - protectedBase`.

### Invariants (always, decimal-safe)

1. `0 ≤ exitedBase ≤ filledBase` and `filledBase ≤ plannedTotalBase` under normal place/fill (reject/clamp overfill).
2. `processedFilledBase ≤ filledBase`.
3. `remainingBase = filledBase - exitedBase`.
4. `protectedBase + unprotectedBase = remainingBase`.
5. `protectedBase ≤ remainingBase` (never SL+TP double count).
6. `sum(TP activated increments for a fill) = that fill qty` (remainder on last TP).
7. Aggregate exit working sizes never imply selling more than `remainingBase` (stop carries reservation; TPs reduce-only).

## Fill accounting vs successful protection

These events are **independent**:

| Step                             | Meaning                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| 1. Fill received                 | Paper execution engine produces a fill (with `fillId`)                                |
| 2. Fill accounted                | `filledBase` (entry) or `exitedBase` (exit) advanced; fill id recorded                |
| 3. Fill processed for allocation | Entry: TP/SL activation lots / `activatedQty` updated; `processedFilledBase` advanced |
| 4. Protection established        | Working exit orders match expected cover → `protectedBase` / status                   |

**`processedFilledBase` means allocation ran, not that protection succeeded.**

### Failure example (entry)

- Entry fill `0.001` BTC accounted and allocated.
- Exit-order establishment fails (e.g. missing working order ids).

Expected:

- `filledBase = 0.001`
- `processedFilledBase = 0.001`
- `protectedBase = 0`
- `unprotectedBase = 0.001`
- `protectionStatus = PROTECTION_FAILED`
- `protectionFailureReason` = meaningful code (e.g. `missing_working_exit_order`)
- Failure also appended to `protectionFailureHistory`

**Do not** re-process the same entry fill id because protection failed.

### Transitions

| From                       | Event                        | To (accounting)                                                                                                                         |
| -------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Unprocessed entry fill     | `activate` with new `fillId` | Account fill → allocate → set `processedFilledBase`; then measure cover → `PROTECTED` / `PARTIALLY_PROTECTED` / `PROTECTION_FAILED` / … |
| Same entry `fillId` replay | `activate`                   | **No-op** on filled/processed/lots                                                                                                      |
| Allocated but uncovered    | `reconcileBracketProtection` | Amend absolute working sizes **or** fail-closed; never bump `filledBase` / `processedFilledBase` / activation lots                      |
| Exit fill new `fillId`     | `applyOcoAfterExitFill`      | Advance `exitedBase` by actual executed qty; record exit fill id; shrink SL; reconcile TP legs                                          |
| Same exit `fillId` replay  | apply OCO                    | **No-op**                                                                                                                               |

Recovery always uses reconcile + absolute expected order quantities.

## Partial take-profit execution

Track **actual executed** quantities (`exitedBase`, leg `filledQty`), not requested.

Repeated partial fills on the same TP order:

| Step       | executed | exitedBase | remainingBase | SL coverage |
| ---------- | -------: | ---------: | ------------: | ----------: |
| Initial    |        — |          0 |         0.001 |       0.001 |
| TP1 first  |   0.0001 |     0.0001 |        0.0009 |      0.0009 |
| TP1 second |  0.00005 |    0.00015 |       0.00085 |     0.00085 |

Requirements:

- Multiple fill events per TP order allowed.
- Deduplicate individual exit fill ids (`processedExitFillIds`).
- After each exit: shrink shared stop coverage; reconcile remaining TP working quantities.
- Never double-count an exit; never `exitedBase > filledBase`.
- Preserve original allocation strategy (proportional activated remains; working = activated − filled, clamped to pool).

## Domain — protection status

```ts
type PaperBracketProtectionStatus =
  | 'NOT_FILLED'
  | 'AWAITING_PROTECTION'
  | 'PROTECTION_PENDING'
  | 'PROTECTED'
  | 'PARTIALLY_PROTECTED'
  | 'PROTECTION_FAILED'
  | 'EXIT_PARTIALLY_FILLED'
  | 'EXIT_COMPLETED'
  | 'UNPROTECTED'
```

### Derivation priority (first match wins)

1. **`EXIT_COMPLETED`** — `filledBase > 0` and `remainingBase == 0`.  
   A flat position is completed even if a historical protection failure exists. Keep history for audit; clear or retain `protectionFailureReason` as **resolved** (builder call: set current `protectionFailureReason = null` when `EXIT_COMPLETED`, history retained).

2. **`PROTECTION_FAILED`** — `remainingBase > 0` and unresolved `protectionFailureReason != null`.

3. **`EXIT_PARTIALLY_FILLED`** — `exitedBase > 0` and `remainingBase > 0` and remaining fully covered (`unprotectedBase == 0`, no unresolved failure).

4. **`UNPROTECTED`** — `remainingBase > 0` and `protectedBase == 0` and not merely awaiting first allocation (`processedFilledBase >= filledBase` or failure already classified).

5. **`PARTIALLY_PROTECTED`** — `remainingBase > 0` and `0 < protectedBase < remainingBase`.

6. **`PROTECTED`** — `remainingBase > 0` and `unprotectedBase == 0` and valid working exits and no unresolved failure.

7. **`AWAITING_PROTECTION` / `PROTECTION_PENDING`** — transitional (`filledBase > processedFilledBase`, or transient order mismatch mid-refresh).

8. **`NOT_FILLED`** — `filledBase == 0`.

**Rationale for putting `EXIT_COMPLETED` above `PROTECTION_FAILED`:** a closed position must not remain visually/operationally “failed unprotected” after the inventory is gone; audit lives in `protectionFailureHistory`.

**Never** emit `PROTECTED` if `unprotectedBase > 0` or working exits cannot cover `remainingBase`.

## Shared OCO pool (unchanged semantics)

- One combined position per bracket.
- One stop protects `remainingBase`.
- N take-profits are reduce-only against the same pool; planned equal split of each newly allocated qty.
- TP fill → increase `exitedBase` by **executed** qty; shrink stop; trim sibling TPs.
- SL fill → increase `exitedBase`; cancel/trim remaining TPs.
- Clamp exit fills so `exitedBase ≤ filledBase`.

## TP allocation and rounding

- Keep remainder-on-last-TP in `splitProportionalAcrossTakeProfits` (export for tests).
- For equal planned weights, `sum(shares) === fillQty`.
- Paper has no exchange lot-size table; exact decimal string equality after remainder distribution.

## Reconciliation

`reconcileBracketProtection(bracket, orders)`:

1. Recompute `remainingBase` and **absolute** expected working sizes from `activatedQty` / `filledQty` / shared pool (never re-append lots or re-bump activated for processed fills).
2. Missing working stop/TP while `remainingBase > 0` → fail-closed: `PROTECTION_FAILED`, `protectedBase = 0` (or partial if only one side missing — prefer fail-closed full uncovered when required legs missing). Append history. **No recreate** in v1.
3. Orders exist but drift → amend toward absolute expected sizes.
4. `filledBase > processedFilledBase` without a new fill id → `AWAITING_PROTECTION` or `PROTECTION_FAILED`; do not invent duplicate allocation.
5. Refresh persisted cover fields + status via `deriveProtectionStatus`.
6. Call after candle processing and on place (`NOT_FILLED` defaults).

Refresh lock + entry/exit fill-id idempotency remain; reconcile creates no fills.

## Client / UI

- Mirror new bracket fields in `src/data/paperTradingSchemas.ts` (including `activationLots`).
- Minimal Paper desk: show `protectionStatus` and unprotected qty (label only).
- OKX Place stays disabled / unsupported.

## Testing (extend existing)

Extend `functions/domain.paperTrading.brackets.test.js`, `execution.test.js`, `refresh.test.js`, client schema tests:

1. Partial entry activation increments.
2. Multiple incremental fills → protection grows; replay entry fill id → no duplicate allocation.
3. Multiple entries filling independently.
4. **Repeated partial TP** on same leg (0.0001 then 0.00005); SL shrinks; TP pool reconciles.
5. Duplicate exit fill id → harmless.
6. Multi TP + stop OCO.
7. Duplicate refresh / entry fill id.
8. Restart: persisted accounting; reconcile restores or fails visibly **without** duplicate lots.
9. Rounding: four TP shares sum exactly to acquired qty.
10. Protection failure after processed fill → `PROTECTION_FAILED`, `processedFilledBase` unchanged on retry; reconcile without re-allocate.
11. `protectedBase` equals remaining when both sides cover remaining — **not** SL+TP sum.
12. Flat position after failure history → `EXIT_COMPLETED`; history retained.
13. `PROTECTED` refused while `unprotectedBase > 0`.

## Builder calls (defaults)

1. Entry candle fills stay all-or-nothing per order when the limit would fill. Partial = ladder subset and/or multi-increment activate in tests.
2. Cover fields + status + fill-id lists persisted after activate/OCO/reconcile.
3. `PROTECTION_PENDING` rarely persists after successful refresh commit.
4. No lot-size table in Paper.
5. OKX remains preview-only.
6. Missing working exits: fail-closed; no auto-recreate.
7. Reconcile amends absolute sizes only.
8. On `EXIT_COMPLETED`, clear current `protectionFailureReason` to `null`; keep `protectionFailureHistory`.
9. Extract `protection.ts` beside `brackets.ts` if helpers grow large; otherwise keep colocated.

## What’s left to the builder

- Exact place defaults for new fields.
- Desk chip vs plain text for status.
- Whether TP “coverage” for `protectedBase` uses sum of TP working qtys or “activated−filled clamped to remaining” (must equal remaining when healthy).

## Acceptance

### Existing (retained)

- Entry orders can exist with CONDITIONAL exits only; no OPEN sells before fills.
- Only acquired base becomes eligible for protection; incremental fills allocated once.
- Explicit protection status + unprotected qty on the bracket.
- Shared OCO never oversells; TP shares sum to allocated increments.
- Failed protection is visible.
- Refresh duplicate-safe; accounting survives restart.
- Security model unchanged; no live exchange integration.

### Added

- `protectedBase` never double-counts TP and SL coverage.
- Protection status reflects actual working exit orders.
- Fill processing (`processedFilledBase`) and successful protection are independent.
- Failed protection reconciles without duplicate allocation / lots.
- Repeated partial TP executions update remaining coverage correctly.
- Duplicate exit fill events are harmless.
- Closed positions always derive `EXIT_COMPLETED`.
- Historical protection failures remain auditable via `protectionFailureHistory`.
