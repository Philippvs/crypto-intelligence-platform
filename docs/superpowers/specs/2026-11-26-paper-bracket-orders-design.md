# Paper bracket orders — design

**Audience:** desk user who already reviews setups and wants to place them on Paper the same way they will on a live venue.  
**Job:** submit a full spot plan (entry ladder + stop + take-profits) from Setup → Open Trade to the Paper exchange, with conditional exits that activate only as entries fill.

Supersedes the Place/non-goals sections of `docs/open-trade-preview.md` for Paper. OKX remains preview-only until a later live phase.

## Intent

Paper must behave like a real exchange **inside the existing Trading Setup workflow**. There is no separate Paper-specific order-creation UI. The Paper Trading dashboard stays the monitor for balance, positions, orders, fills, and performance.

## Goals

- Add venue `paper` on `/exchanges` (label e.g. “Paper”).
- Select Paper in Setup → Open Trade; configure the same ladder / stop / TPs as today.
- **Place** submits the entire plan immediately to Paper.
- Persist the full plan at submit time (entries + stop + TP instructions).
- Entry ladder orders are active immediately.
- Exit instructions become executable only for quantities that have actually filled on entries.
- Support partial entry fills.
- TP fills reduce remaining protective stop quantity (and vice versa under OCO).
- Cancelling unfilled entry orders does **not** cancel protection for already-filled size.
- Stop loss has distinct trigger vs execution semantics; gaps handled conservatively.
- An exit must **never** execute in the same 15m candle in which its corresponding entry quantity was filled; it becomes eligible only from the **next fully closed** 15m candle (no intrabar look-ahead).
- If stop and take-profit both qualify in the same _eligible_ candle, stop executes first.
- Shared OCO pool: total executed exit quantity ≤ total filled entry quantity; stop size shrinks as TPs execute; no double-reservation.
- Never execute an exit before its corresponding entry fill; never negative position / oversell.
- Real and Paper placement share one exchange integration boundary; Paper has its own deterministic execution implementation.

## Non-goals

- Live OKX signing, API keys, or passphrase storage.
- Futures / margin / short spot.
- A second frontend flow for creating Paper orders from setups.
- Replacing or removing the existing Paper Trading desk (manual single-order UI may remain for ad-hoc orders).
- Amending a live bracket’s prices after place (cancel + new place is enough for v1).

## Anti-goals

- Preview-only Place for Paper (button stays disabled / “soon”).
- Fire-and-forget OPEN sell exits that reserve inventory before entries fill.
- Double-reserving the same base across stop + every TP as independent sells.
- Paper-only screens that bypass the exchange abstraction.

## Approaches considered

| Approach                                                                                                                                                                     | Trade-off                                                                | Decision   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------- |
| **A. Conditional bracket domain** — persist bracket + entry orders immediately; exits CONDITIONAL until activated by fills; shared OCO protection pool; extend candle engine | Matches real bracket/OCO semantics; more domain work                     | **Chosen** |
| B. Place only entry limits; attach exits after full fill                                                                                                                     | Simpler engine; breaks “persist entire plan” and partial-fill protection | Rejected   |
| C. Separate Paper place UI from Open Trade                                                                                                                                   | Faster local hack; violates “same workflow / same boundary”              | Rejected   |

## Constraints

- Stack and layers unchanged (`routes → pages → components → hooks → data → firebase`; callables in `functions/`).
- No new npm dependencies.
- Paper refresh / candle model stays **15m** + `CONSERVATIVE` execution family.
- Decimal money strings and existing portfolio reservation rules remain the source of truth for cash/qty.
- Firestore: client may create exchange docs; paper ledger writes stay Admin-SDK-only via callables.

## Product flow

```
/exchanges          → add venue Paper (mode simulated)
/setups Open trade  → pick Paper → same plan UI → Place enabled
callable            → placePaperBracket(plan + setup refs)
paper refresh       → fills entries → activates exits → OCO execution
/paper-trading      → monitor account, orders, brackets, fills, equity
```

## Exchange integration boundary

One client entry point submits a built spot plan to a user exchange:

```ts
submitSpotOrderPlan(input: {
  userId: string
  exchange: ExchangeDocument
  setup: { id: string; revision: number; asset: string; direction: 'long' | 'short' }
  plan: SpotOrderPlanOk
}): Promise<SubmitSpotOrderPlanResult>
```

Routing (builder call):

- `venue === 'paper'` → ensure paper account → `placePaperBracket` callable → `{ status: 'accepted', bracketId }`.
- `venue === 'okx'` → `{ status: 'unsupported', reason: 'okx_preview_only' }` (Place stays disabled when selected).

UI: Place is enabled only when the selected exchange can accept plans (`venue === 'paper'`). No Paper-specific dialog fork — same Open Trade dialog, badge/copy switches from “Preview” to “Paper” when Place is live.

### Exchange document

- `venue`: `'okx' | 'paper'`
- `mode`: `'preview'` for OKX, `'simulated'` for Paper (set automatically on create; not a free-form user choice)
- `label`, `quoteCurrency`, `createdAt` unchanged in spirit
- Firestore rules allow create for both venues with the matching mode

At most one Paper exchange doc per user is enough for v1; creating a second may be rejected by callable/client validation (builder call: reject duplicate `venue === 'paper'`).

## Domain model — paper bracket

New collection (Admin write, owner read): `users/{uid}/paperBrackets/{bracketId}`.

Conceptual shape:

```ts
type PaperBracket = {
  id: string
  exchangeId: string
  setupId: string
  setupRevision: number
  asset: string
  symbol: string // e.g. BTC/USDT from asset + quoteCurrency
  status: 'OPEN' | 'CLOSED' | 'CANCELLED'
  quoteCurrency: string
  quoteAmount: string
  ladderCount: number
  entryLow: string
  entryHigh: string
  plannedTotalBase: string
  filledBase: string
  exitedBase: string
  /** Protected size = filledBase - exitedBase; OCO pool for exits */
  entryOrderIds: string[]
  stop: {
    triggerPx: string
    rule: 'from_setup' | 'floor_minus_1pct'
    plannedQty: string
    activatedQty: string
    filledQty: string
    workingOrderId: string | null
  }
  takeProfits: Array<{
    id: string
    px: string
    plannedQty: string
    activatedQty: string
    filledQty: string
    workingOrderId: string | null
  }>
  createdAt: string
  updatedAt: string
}
```

### Orders

Extend `PaperOrder` (additive):

- `type`: `'LIMIT' | 'STOP_MARKET'`
- `status`: existing `'OPEN' | 'FILLED' | 'CANCELLED'` plus `'CONDITIONAL'`
- `triggerPrice?: string` (required for `STOP_MARKET`)
- `bracketId?: string`
- `ocoGroupId?: string` (bracket id is fine)
- `role?: 'ENTRY' | 'STOP' | 'TAKE_PROFIT'`

**Place behavior**

1. Ensure paper account; map `asset` + quote → `symbol`; require pair in `allowedPairs` (or auto-add pair if missing — builder call: **require pair already allowed**; surface clear error).
2. Create bracket doc with full planned stop/TPs (`activatedQty`/`filledQty` = 0).
3. Create ENTRY `LIMIT` BUY orders `OPEN` immediately; reserve cash like today’s buys; link `bracketId`.
4. Create STOP + TP orders as `CONDITIONAL` immediately (persisted plan); **no** position reservation yet; link `bracketId` / `ocoGroupId`.
5. Return bracket id.

### Activation (on entry fill)

For each ENTRY fill quantity `q`:

- `filledBase += q`
- `stop.activatedQty += q`; ensure working STOP order reflects activated−filled stop size (promote `CONDITIONAL` → `OPEN` when activated > 0, or amend quantity).
- Split `q` across take-profits in proportion to each TP’s `plannedQty / plannedTotalBase` (equal plans ⇒ equal split); bump each `activatedQty`; promote/amend working TP limits.
- Reservation for the OCO group: reserve **once** for `protectedBase = filledBase - exitedBase`, not once per leg. Working STOP/TP orders in the same `ocoGroupId` share that pool (see execution).

### Cancel entry

- Cancelling an unfilled ENTRY releases its cash reservation and marks that order `CANCELLED`.
- Bracket stays `OPEN` if any filled size remains protected or other entries remain open.
- CONDITIONAL/OPEN exits for already activated size stay; reduce only planned remainder that can never fill (optional v1: leave planned figures; do not reduce activated).
- Cancelling the last open entry does **not** cancel stop/TP for filled size.

### OCO / oversell

- Executable exit size for a bracket ≤ `protectedBase`.
- TP fill of `q`: `exitedBase += q`; reduce stop working size by `q`; if stop working hits 0, cancel stop order.
- Stop fill of `q`: `exitedBase += q`; cancel or reduce all TP working sizes so remaining TP working sum ≤ new protectedBase (typically cancel remaining TPs for that bracket slice).
- Never allow position quantity &lt; 0; never fill an exit that would sell more than available unreserved non-OCO qty + this group’s pool.

## Execution semantics (Paper)

Processed inside the existing 15m refresh / `processCandlesForSymbol` path (extended).

### Entry LIMIT buys

Unchanged conservative limit rules (reuse `wouldFillLimitOrder`).

### Stop (long)

- **Eligible** only if: status is `OPEN` (activated), and the candle is a **later fully closed 15m candle** than the candle that filled the corresponding entry quantity (see next-candle rule).
- **Trigger:** the candle reaches the stop price (`candle.low <= triggerPrice` for a long stop).
- **Execution price:**
  - if the candle **opens beyond** the stop (`candle.open <= triggerPrice`) → execute at **`candle.open`**;
  - otherwise → execute at the **stop / trigger price** under the existing conservative simulation model.
- Full working quantity fills when triggered (stop-market); no partial stop slice inside one candle beyond working size.

### Take-profit LIMIT sells

- Only `OPEN` TP orders; same eligibility clock as stops (next candle after corresponding entry fill).
- Must respect **limit-price protection** (reuse conservative `wouldFillLimitOrder` for sells — never fill worse than limit).
- Evaluated only after OCO stop priority below.

### Next-candle exit eligibility (no same-candle exit)

- When an entry fills on candle `T`, the quantity activated by that fill must **not** be exit-executable on candle `T`.
- That quantity becomes eligible starting with the **next fully closed** 15m candle (`T+1` and later).
- Rationale: unknown intrabar path would otherwise allow look-ahead bias between entry and exit in the same bar.
- Implementation sketch: track `exitEligibleAfterOpenTime` (or per-qty activation candle open time) on activated size / working exit orders; `isOrderEligibleForCandle` for exits requires `candle.openTime > activationCandleOpenTime` (strictly after), not merely `>= firstEligibleAfter(createdAt)`.

### Eligible-candle OCO priority

On an eligible candle for a bracket’s OCO group:

1. Process ENTRY fills for this candle first (activation only; no exits on newly filled size this candle).
2. If stop triggers, execute stop first up to `protectedBase`.
3. Then evaluate TPs against remaining `protectedBase`, with limit protection.
4. If SL and TP both qualify in the same eligible candle, **SL wins**.
5. Never oversell: `exitedBase <= filledBase` at all times; shared pool without double-reserving assets.

### Shared OCO quantity invariant

- `sum(executed exit qty) <= sum(filled entry qty)` for the bracket (`exitedBase <= filledBase`).
- Protective stop working quantity decreases as take-profits execute.
- All exits operate against one remaining position pool (`protectedBase = filledBase - exitedBase`); stop carries the group reservation; TPs are reduce-only (no additive per-TP reservation).

### Partial entry fills

Supported by per-fill activation. Multiple ladder levels may fill across candles; protection grows with `filledBase`; each slice respects next-candle eligibility independently.

## Frontend

- `/exchanges`: venue select includes Paper; creating Paper sets `mode: 'simulated'`.
- `OpenTradeDialog`: Place enabled for Paper; calls `submitSpotOrderPlan`; success closes or shows bracket id + link copy to Paper desk; errors surfaced inline.
- No new setup-side order builder.
- Paper desk: continue to list orders/fills/positions; show `CONDITIONAL` orders (or bracket summary) so the persisted plan is visible. Minimal UI addition — filter/label by status/role — not a second placement workflow.

## Testing emphasis (design-level)

- Place persists bracket + conditional exits + open entries.
- Entry partial fill activates proportional exits; no exit before fill.
- TP reduces stop; stop cancels/reduces TPs; no oversell (`exitedBase <= filledBase`).
- Cancel unfilled entry keeps protection for filled size.
- Gap through stop: open beyond stop → fill at open; else at stop.
- Entry fill on candle T: exit does **not** fill on T even if price would trigger; exit may fill on T+1.
- On an eligible candle where SL and TP both qualify: only SL fills.
- Limit TPs never fill through the limit (price protection).
- `submitSpotOrderPlan` routes paper vs okx without UI special-casing beyond enablement.

## Acceptance tests (required)

| ID  | Case                                                      | Expect                                                       |
| --- | --------------------------------------------------------- | ------------------------------------------------------------ |
| A1  | Entry fills on candle T; stop would trigger on T          | No exit fill on T; stop still OPEN/activated                 |
| A2  | Same as A1, then candle T+1 still through stop            | Stop fills on T+1                                            |
| A3  | Candle opens beyond stop (`open < trigger`)               | Fill price = `open`                                          |
| A4  | Candle trades through stop but `open > trigger`           | Fill price = `trigger`                                       |
| A5  | Eligible candle: SL and TP both qualify                   | SL fills; TP unchanged / cancelled per OCO; no double sell   |
| A6  | TP limit: high reaches limit with conservative sell rules | Fills at limit when model says fill; never worse than limit  |
| A7  | Partial entry then TP then more entry                     | `exitedBase <= filledBase` always; stop qty shrinks after TP |
| A8  | Attempted exit size &gt; protectedBase                    | Rejected / clamped; position never negative                  |

## Builder calls (defaults)

1. Duplicate Paper exchange → reject.
2. Symbol must already be on paper `allowedPairs`.
3. OKX Place remains disabled (`unsupported`).
4. Exits never execute on the same candle as their corresponding entry fill; eligible from next closed 15m candle.
5. Stop working order carries the OCO reservation; TPs are reduce-only against the shared pool (no additive per-TP reservation).
6. No post-place price amend in v1.
