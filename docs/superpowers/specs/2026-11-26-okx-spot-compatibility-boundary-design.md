# OKX Spot compatibility boundary — design

**Audience:** engineers extending order planning / Open Trade preview; anyone reading Linear PP-11.  
**Job:** make OKX Spot preview honest about what docs allow vs what is unverified for shared-inventory multi-TP strategies — without live trading and without changing Paper’s shared OCO pool.

**Linear:** [PP-11](https://linear.app/philipp-personal-projects/issue/PP-11/okx-spot-order-compatibility-capability-model-planner-and-preview) (+ PP-12…PP-17)  
**Research:** `docs/superpowers/research/okx-spot-order-capabilities.md`  
**Related:** Paper bracket / protection designs (`2026-11-26-paper-bracket-orders-design.md`, `2026-11-26-paper-protection-hardening-design.md`)  
**Repo:** `crypto-intelligence-platform/cetus` only — do not introduce a sibling trading application.

---

## Intent and why

The BTC Spot strategy (scale-in buys, four TP levels, one common stop) is a **domain intent**. Paper can simulate it with a **shared OCO pool**. OKX docs support **independent** Spot OCO algos and do **not** prove that four concurrent OCOs safely manage one BTC inventory.

Without an explicit compatibility boundary, the preview can imply that “OCO exists on OKX ⇒ this strategy is placeable,” which is false for strategy-faithful shared protection.

## Goals

- Keep OKX in **preview mode** only (`venue: okx`, `mode: preview`).
- Classify order types, legs, and complete strategies as **DOCUMENTED | UNVERIFIED | UNSUPPORTED**.
- Never claim four independent OCOs provide **shared position-level protection**.
- Distinguish **documented API support** from **unverified execution behavior**.
- Never guarantee conditional exits will execute successfully merely because an algo would be accepted.
- Preserve Paper’s shared OCO pool as an **independent** simulation model (PP-17).
- Reject strategies that require unverified behavior as **fully executable**.
- Keep live OKX gated (PP-16): no credentials, CCXT, signing, or place path without a separately approved adapter + security design + Demo Trading validation.

## Non-goals

- Live OKX execution or Demo Trading integration in this epic.
- Changing Paper to four independent OCO pairs.
- Silent fallback from OCO to independent TP + SL conditionals.
- Claiming Paper OCO ≡ OKX Spot OCO.
- Fetching live instrument specs from OKX APIs (no credentials); use **static instrument fixtures** only.
- Expanding the strategy validator beyond **Open Trade** in this iteration.
- Fill-scenario controls in the Open Trade UI (those stay in unit tests).

## Anti-goals

- Green “success” UI for UNVERIFIED combinations or non-executable strategies.
- Optimistic capability defaults (`true` / DOCUMENTED when unknown).
- Reusing Paper capabilities as OKX capabilities.
- Inferring complete-strategy compatibility by aggregating individual leg statuses.
- Letting P&L / R:R presentation imply that OKX can execute the complete strategy.
- Implying exit orders are immediately executable before entry fills.

## Approaches

| Approach                                                                                                                                                                                                                                    | Trade-off                                               | Decision   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------- |
| **A. Capability matrix + annotated venue plan** — keep domain strategy / `buildSpotOrderPlan` as intent; add OKX capability snapshot + validator that emits per-leg **and** strategy-level classifications; Open Trade preview renders them | Clear separation; matches PP-13/14; minimal Paper touch | **Chosen** |
| B. Replace plan with OKX-native four-OCO encoding only                                                                                                                                                                                      | Implies placeability; fights research verdict           | Rejected   |
| C. UI copy-only change (no domain types)                                                                                                                                                                                                    | Copy drifts; not enforceable in tests                   | Rejected   |

## Compatibility classifications (locked)

```ts
type ExchangeCompatibility =
  | 'DOCUMENTED' // Explicitly supported by official documentation
  | 'UNVERIFIED' // Requires exchange-level (Demo) testing
  | 'UNSUPPORTED' // Explicitly prohibited by the exchange
```

| Label       | Meaning                                              | Preview treatment                                             |
| ----------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| DOCUMENTED  | Official docs explicitly support this order/feature  | May show as documented / previewable; still not “live placed” |
| UNVERIFIED  | Docs incomplete or behavior needs Demo               | Show with warning; **not** fully executable                   |
| UNSUPPORTED | Explicit ban / error (e.g. Spot attach 51094, 51077) | Reject; show prohibition reason                               |

**Rule:** a strategy that requires any UNVERIFIED (or UNSUPPORTED) behavior for its intended protection model must **not** be presented as fully executable.

### Architectural invariant (locked)

**Strategy compatibility must be evaluated at the complete strategy level. It must never be inferred by aggregating individual order-leg compatibility statuses.**

The capability model must distinguish all four of:

1. **Individual order-type capability** — what the venue documents for a type in isolation (e.g. Spot limit sell).
2. **Individual leg compatibility** — classification of one planned leg against that type capability.
3. **Complete strategy compatibility** — classification of the full entry+exit intent as an executable venue strategy.
4. **Execution readiness** — whether the preview may present the plan as fully executable on that venue (false when strategy compatibility is UNVERIFIED or UNSUPPORTED, and always false for OKX place in this epic).

PP-15 must include regression tests that prove strategy-level status is not derived from “all legs DOCUMENTED ⇒ strategy DOCUMENTED.”

### BTC reference strategy matrix (from research)

| Piece                                                                             | Classification                                | Notes                                                               |
| --------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------- |
| 3× Spot LIMIT BUY                                                                 | DOCUMENTED                                    | Place order                                                         |
| Individual Spot LIMIT sell (TP leg in isolation)                                  | DOCUMENTED where research supports limit sell | Does **not** make the exit bundle executable                        |
| Individual stop-market-style exit leg in isolation                                | Per research / capability snapshot            | Does **not** make the exit bundle executable                        |
| **Complete exit bundle** (1 stop-market + N limit TPs as shared protection)       | **UNVERIFIED**                                | Not established as executable shared protection on OKX Spot         |
| Complete strategy (entries + that exit bundle) on OKX                             | **UNVERIFIED** / not fully executable         | Strategy verdict takes precedence over leg statuses                 |
| Single Spot OCO (`ordType=oco`, condition TP limit after trigger, SL market `-1`) | DOCUMENTED (params); fill success UNVERIFIED  | Not the preview’s primary exit encoding                             |
| Four independent OCOs as shared inventory protection                              | **UNVERIFIED**                                | Must not be claimed                                                 |
| Attached split TPs + cost-price SL on Spot                                        | **UNSUPPORTED**                               | 51077 / related attach rules                                        |
| Attached resting TP limit on Spot (`tpOrdKind=limit` attach)                      | **UNSUPPORTED**                               | 51094                                                               |
| Paper shared OCO pool                                                             | N/A (simulation)                              | Separate model; **not** equivalent to multiple independent OKX OCOs |

## Domain model (builder-facing)

Keep layers separate:

1. **Strategy intent** — setups / planned entries, TP %, common SL (domain).
2. **Canonical spot plan** — existing `buildSpotOrderPlan` (ladder buys, stop, TPs) as venue-agnostic intent.
3. **Venue capability snapshot** — explicit OKX (and Paper) capability objects; unknowns are not defaulted to DOCUMENTED.
4. **Validated venue preview** — per-leg compatibility **and** independent complete-strategy compatibility + execution readiness + structured errors.
5. **Paper adapter** — unchanged shared OCO semantics on accept.
6. **OKX adapter** — preview-only; submit stays rejected (`okx_preview_only` or richer structured reason).

### First validator consumer (locked)

- **Open Trade** is the only initial consumer of the strategy validator.
- Do not expand validator integration to other trading surfaces in this iteration.

### Capability model (illustrative; may be more granular)

```ts
type CapabilityKnowledge = 'documented' | 'unsupported' | 'unverified'

interface SpotOrderCapabilities {
  limitBuy: CapabilityKnowledge
  limitSell: CapabilityKnowledge
  conditionalStopMarket: CapabilityKnowledge
  oco: CapabilityKnowledge
  ocoTakeProfitLimitAfterTrigger: CapabilityKnowledge // condition + tpOrdPx ≠ -1
  ocoStopLossMarket: CapabilityKnowledge
  multipleIndependentOcoOrders: CapabilityKnowledge // API cap exists; not shared pool
  sharedInventoryAcrossMultipleOco: CapabilityKnowledge // expected: unverified
  attachedSplitTakeProfitsWithStopLossSpot: CapabilityKnowledge // expected: unsupported
  attachedTpLimitKindSpot: CapabilityKnowledge // expected: unsupported
}
```

OKX snapshot is authored from research (static in-repo). Paper snapshot describes **simulation** capabilities separately — never copied into the OKX snapshot.

### Validation rules (minimum)

- Evaluate **leg** compatibility from individual order-type capability.
- Evaluate **complete strategy** compatibility separately (for the Paper-shaped OKX exit bundle: **UNVERIFIED**).
- **Execution readiness** is false when strategy compatibility is UNVERIFIED or UNSUPPORTED; for OKX in this epic it remains non-placing regardless.
- Never set strategy compatibility by aggregating leg statuses (invariant above).
- Limit BUY legs alone → DOCUMENTED when OKX `limitBuy` is documented.
- Attached split-TP shapes → UNSUPPORTED with error-code references (51076/77/83/90/94 scoped to Place-order attach — do not mis-apply to algo OCO without research).
- Unknown capability field → UNVERIFIED (never DOCUMENTED by default).
- No silent rewrite to independent TP+SL or to four executable OKX OCOs.

### Quantity / fills (locked)

- Open Trade shows **full-ladder planned quantities** only.
- **Fill scenarios stay out of the UI**; cover them in **unit tests**.
- Copied / displayed order plans must explicitly identify exits as **conditional / after-fill**.
- Never imply that exit orders are immediately executable before entry fills.
- Decimal-safe arithmetic; **static instrument fixtures** for `lotSz` / `minSz` / `tickSz` (no live instruments API).
- Never allow exit allocation &gt; available/acquired base in the planning model.
- **Show residual-quantity and lot-size warnings in the preview whenever calculated values are non-zero.**

Paper continues to activate exits only after fills (existing engine).

## Preview UI (locked)

### Exit rows (OKX)

Keep the current **Paper-shaped** exit rows visible — do **not** collapse into a single strategy-level summary:

- One stop-market exit.
- N limit take-profit exits.

For each exit leg:

- Classify by its own documented capability.
- Show per-leg compatibility notes.
- A limit TP may be `DOCUMENTED` in isolation where research supports it.
- Do **not** infer that individually documented types make the combined strategy executable.

The **complete exit bundle** (and thus complete OKX strategy preview for this shape) receives strategy-level classification **`UNVERIFIED`**, with clear copy that:

- The bundle is not established as executable shared protection on OKX Spot.
- Individual order-type support does not establish safe shared-inventory protection.
- Paper’s shared OCO pool is simulation-specific and must not be represented as equivalent to multiple independent OKX OCOs.

**The strategy-level verdict takes precedence over individual leg classifications** for execution readiness and “fully executable” presentation.

### Each displayed order also shows

- Side, order type, trigger / execution price, quantity (planned full-ladder)
- Parent strategy relationship (if any)
- Leg compatibility: DOCUMENTED | UNVERIFIED | UNSUPPORTED
- Validation errors / research-backed reasons
- Explicit **conditional / after-fill** for exits
- Venue: Paper (simulated) vs OKX (preview only)

### P&L and risk/reward (locked)

- Keep P&L and R:R as **domain math**, even when the complete strategy is not fully executable.
- Do **not** suppress or alter mathematically valid strategy metrics because of exchange incompatibility.
- Use **neutral** styling — not success styling.
- Label explicitly, e.g.  
  `Theoretical strategy metrics · based on planned full-ladder quantities`
- Display **execution compatibility** separately and prominently.
- Never let P&L or R:R imply that the exchange can execute the complete strategy.

Copy must also state that documented acceptance ≠ guaranteed execution for conditionals.

## Live-adapter gates / safety (locked)

- OKX remains preview-only.
- No live OKX execution, API credentials, signing, CCXT, or autonomous trading in this epic.
- `submitSpotOrderPlan` for OKX remains non-placing.
- Paper shared OCO semantics remain separate and unchanged (PP-17).
- Demo Trading = future epic only (separate approval).

## Tests (map to PP-15)

- Strategy planning: 3 buys, 4 TPs, 100% allocation, one common SL in domain, decimal math, idempotency unchanged.
- Capability: documented limit buys; unsupported attach shapes; unknown → UNVERIFIED; error-code scoping.
- **Invariant:** strategy compatibility is not inferred from aggregating leg statuses; fixture where all legs DOCUMENTED but strategy UNVERIFIED / not execution-ready.
- Distinction tests: order-type capability vs leg compatibility vs complete strategy compatibility vs execution readiness.
- Exit qty (unit tests, not UI): unfilled / partial / aggregate fills; rounding; fees/residue; never oversell.
- Preview: per-leg rows + strategy UNVERIFIED banner; residual/lot warnings when non-zero; exits labeled conditional/after-fill; P&L neutral + theoretical label; Paper distinguishable.
- Regression: Paper brackets, fill idempotency, protection, duplicate placement; live gates stay closed.

## What’s left to the builder

- Exact file layout under `src/data/` for capabilities + validator (follow layer rules).
- How aggressively to refactor `SpotOrderPlanOk` vs wrap it with a validated preview type.
- Exact static fixture values for BTC-USDT `lotSz` / `minSz` / `tickSz` (must match a documented public instruments snapshot or clearly labeled test fixture).
- Exact preview copy strings (must satisfy the locked meanings above).

## Builder calls (settled)

1. Classifications: **DOCUMENTED | UNVERIFIED | UNSUPPORTED**.
2. Approach A; Open Trade is the only initial validator consumer.
3. Full-ladder planned quantities in UI; fill scenarios in unit tests only; exits labeled conditional / after-fill.
4. Residual / lot warnings in preview when non-zero; static fixtures only.
5. Keep Paper-shaped exit rows; per-leg notes; **exit bundle / strategy = UNVERIFIED**; strategy verdict precedes legs.
6. P&L / R:R remain domain math with neutral styling and theoretical label; compatibility shown separately.
7. Architectural invariant: never aggregate legs into strategy compatibility.
8. Paper OCO semantics unchanged; no live/Demo in this epic.

---

## Approval

Approve this design to unlock `writing-plans` and implementation under PP-13 → PP-14 → PP-15 (with PP-16/17 as gates). **No implementation or plan writing until formal approval.**
