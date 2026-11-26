# Paper bracket orders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users add a Paper exchange and Place a full setup plan (ladder + stop + TPs) as a conditional bracket that executes deterministically on Paper.

**Architecture:** Extend exchange venue/mode for `paper`; add `submitSpotOrderPlan` as the only client placement boundary; implement `placePaperBracket` + bracket activation/OCO inside the existing paper refresh/execution engine; enable Place in the existing Open Trade dialog only for Paper.

**Tech Stack:** TypeScript, Vitest, Firebase callables + Firestore, React/MUI/TanStack Query (existing).

**Spec:** `docs/superpowers/specs/2026-11-26-paper-bracket-orders-design.md`

## Global Constraints

- No new dependencies
- Layers: routes → pages → components → hooks → data → firebase; server domain in `functions/src/domain/paperTrading/`
- Paper ledger writes Admin-SDK only
- Spot long only; OKX remains preview/unsupported for Place
- Decimal string money helpers stay authoritative
- Follow existing paper test style under `functions/domain.paperTrading.*.test.js`

## Review Focus

- Entry fill on candle T must **not** allow any exit on T (acceptance A1); exit eligible from next closed 15m candle (A2) — Task 5.
- Gap-open beyond stop → fill at `open` (A3); otherwise fill at stop/trigger (A4) — Task 5.
- Eligible candle where SL and TP both qualify → SL wins, no oversell (A5) — Task 5.
- Shared OCO pool: `exitedBase <= filledBase`; stop shrinks on TP; no double-reservation (A7–A8) — Tasks 4–5.
- Cancel unfilled entry after partial fill: protection remains — Task 4.
- Client Place with OKX selected: disabled / unsupported — Task 6.

## File map

| File | Role |
| --- | --- |
| `src/data/exchangeSchemas.ts` | Add `paper` venue + `simulated` mode |
| `src/data/createExchange.ts` / `ExchangesPage` / `firestore.rules` | Create Paper exchange docs |
| `src/data/submitSpotOrderPlan.ts` | Exchange placement boundary |
| `src/hooks/useSubmitSpotOrderPlan.ts` | Mutation hook |
| `src/components/setups/OpenTradeDialog.tsx` | Enable Place for Paper |
| `functions/src/domain/paperTrading/schema.ts` | Bracket + extended order types |
| `functions/src/domain/paperTrading/brackets.ts` | Place, activate, OCO qty helpers |
| `functions/src/domain/paperTrading/execution.ts` | Stop trigger/gap + two-phase candle |
| `functions/src/domain/paperTrading/service.ts` / `repository.ts` / `refresh.ts` | Wire place + persist activation |
| `functions/src/index.ts` | `placePaperBracket` callable |
| `src/data/paperTradingApi.ts` / desk (minimal) | Callable client + show CONDITIONAL if needed |
| Tests | `functions/domain.paperTrading.brackets.test.js`, execution tests, client unit tests as listed |

---

### Task 1: Exchange venue `paper`

**Files:**
- Modify: `src/data/exchangeSchemas.ts`
- Modify: `src/data/createExchange.ts`
- Modify: `src/pages/ExchangesPage.tsx`
- Modify: `firestore.rules`
- Test: `src/data/exchangeSchemas.test.ts` (create if missing)

**Interfaces:**
- Consumes: existing `createExchange` / page form
- Produces: `ExchangeVenue = 'okx' | 'paper'`; `ExchangeMode = 'preview' | 'simulated'`; create Paper → `mode: 'simulated'` automatically; create OKX → `mode: 'preview'`

- [ ] **Step 1: Write failing tests** for parse/create accepting `venue: 'paper'` with mode `simulated`, rejecting `paper`+`preview` and `okx`+`simulated`.

- [ ] **Step 2: Run tests — expect FAIL**

Run: `pnpm exec vitest run src/data/exchangeSchemas.test.ts`

- [ ] **Step 3: Implement schema + `createExchange` mode mapping + ExchangesPage MenuItem + Firestore rules for both venues/modes. Reject second Paper exchange in `createExchange` by listing existing docs and throwing if one with `venue === 'paper'` exists.**

- [ ] **Step 4: Run tests — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add src/data/exchangeSchemas.ts src/data/createExchange.ts src/pages/ExchangesPage.tsx firestore.rules src/data/exchangeSchemas.test.ts
git commit -m "feat(exchanges): allow Paper venue with simulated mode"
```

---

### Task 2: Paper order + bracket schema

**Files:**
- Modify: `functions/src/domain/paperTrading/schema.ts`
- Create: `functions/src/domain/paperTrading/brackets.ts` (types + pure helpers stubs ok)
- Test: `functions/domain.paperTrading.brackets.test.js`

**Interfaces:**
- Produces:
  - `PaperBracket` type as in spec
  - `PaperOrder` extended fields: `type: 'LIMIT' | 'STOP_MARKET'`, `status` includes `CONDITIONAL`, optional `triggerPrice`, `bracketId`, `ocoGroupId`, `role`
  - `parsePlacePaperBracketInput(raw)` → `{ exchangeId, setupId, setupRevision, asset, quoteCurrency, plan }` where `plan` mirrors `SpotOrderPlanOk` numeric fields as decimals/numbers validated at boundary
  - `symbolFromAssetQuote(asset: string, quoteCurrency: string): string` → `${ASSET}/${QUOTE}`

- [ ] **Step 1: Write failing tests** for `symbolFromAssetQuote('btc', 'usdt') === 'BTC/USDT'` and parse rejecting short direction / empty entries.

- [ ] **Step 2: Run — expect FAIL**

Run: `pnpm --dir functions test domain.paperTrading.brackets.test.js`

- [ ] **Step 3: Implement schema extensions + parse + symbol helper**

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add functions/src/domain/paperTrading/schema.ts functions/src/domain/paperTrading/brackets.ts functions/domain.paperTrading.brackets.test.js
git commit -m "feat(paper): add bracket schema and place input parse"
```

---

### Task 3: Repository + `placePaperBracket` service

**Files:**
- Modify: `functions/src/domain/paperTrading/repository.ts`
- Modify: `functions/src/domain/paperTrading/service.ts`
- Modify: `functions/src/domain/paperTrading/createPaperTradingStack.ts`
- Modify: `functions/src/index.ts`
- Modify: `src/data/paperTradingApi.ts`
- Test: `functions/domain.paperTrading.brackets.test.js` (memory repo pattern like existing paper tests)

**Interfaces:**
- Consumes: Task 2 parse + existing cash reservation buy path
- Produces:
  - `repository.saveBracket`, `getBracket`, `listBrackets`, extend `commitFillBatch` / order saves to allow CONDITIONAL
  - `service.placeBracket(userId, raw): Promise<PaperBracket>`
  - Callable `placePaperBracket`
  - Client `placePaperBracket(input): Promise<PaperBracket>`

Place algorithm (service):

1. `ensureAccount`; parse input; `symbol = symbolFromAssetQuote(asset, quoteCurrency)`.
2. If `!account.allowedPairs.includes(symbol)` throw clear error.
3. Create bracket id; create ENTRY OPEN LIMIT buys (reserve cash sequentially; fail if insufficient).
4. Create STOP_MARKET CONDITIONAL + TP LIMIT CONDITIONAL orders (no qty reservation).
5. Persist bracket + orders atomically (batch); return bracket.

- [ ] **Step 1: Write failing test** `placeBracket persists N entry OPEN orders, 1 stop CONDITIONAL, M tp CONDITIONAL, bracket planned totals; no reservedQuantity on conditional exits`.

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement repository methods + service.placeBracket + callable + client API**

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add functions/src/domain/paperTrading/repository.ts functions/src/domain/paperTrading/service.ts functions/src/domain/paperTrading/createPaperTradingStack.ts functions/src/index.ts src/data/paperTradingApi.ts functions/domain.paperTrading.brackets.test.js
git commit -m "feat(paper): placePaperBracket persists conditional bracket"
```

---

### Task 4: Activation + cancel-entry semantics (pure)

**Files:**
- Modify: `functions/src/domain/paperTrading/brackets.ts`
- Test: `functions/domain.paperTrading.brackets.test.js`

**Interfaces:**
- Produces:
  - `activateBracketOnEntryFill(bracket, orders, fillQty): { bracket, orders }`
  - `applyOcoAfterExitFill(bracket, orders, leg: 'STOP' | 'TAKE_PROFIT', fillQty): { bracket, orders }`
  - `afterCancelEntry(bracket, cancelledOrderId): PaperBracket` (status only; does not clear activated exits)

Rules pinned by tests:

- Partial `fillQty` increases `filledBase` / `stop.activatedQty` / proportional TP `activatedQty`.
- Promoting: when `activatedQty > filledQty` on a leg, that leg’s working order becomes `OPEN` with quantity `activated - filled` (stop reserves that qty once for the group; TPs OPEN without additive `reservedQuantity`).
- TP fill reduces stop working qty; stop fill reduces/cancels TP working qtys; `exitedBase` updates; never `exitedBase > filledBase`.
- Cancel entry does not zero `activatedQty`.

- [ ] **Step 1: Write failing tests** for the bullets above (table-driven quantities).

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement pure helpers**

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add functions/src/domain/paperTrading/brackets.ts functions/domain.paperTrading.brackets.test.js
git commit -m "feat(paper): bracket activation and OCO quantity helpers"
```

---

### Task 5: Execution engine — stops, gaps, next-candle exits (critical)

**Files:**
- Modify: `functions/src/domain/paperTrading/execution.ts`
- Modify: `functions/src/domain/paperTrading/refresh.ts` (wire bracket load/save if needed)
- Modify: `functions/src/domain/paperTrading/portfolio.ts` (available qty respects shared OCO pool)
- Test: `functions/domain.paperTrading.execution.test.js` (extend or create)

**Interfaces:**
- Consumes: Task 4 helpers; existing `wouldFillLimitOrder` for entries/TPs
- Produces:
  - `wouldTriggerStop(order, candle): boolean` — long: `candle.low <= triggerPrice`
  - `stopExecutionPrice(order, candle): string` — if `open <= trigger` then `open`, else `trigger`
  - Exit eligibility: quantity activated on candle `T` is executable only on candles with `openTime > T` (next fully closed 15m candle onward)
  - `processCandlesForSymbol`: per candle — fill entries → activate (mark activation candle) → on **eligible** size only, evaluate STOP then TPs; skip CONDITIONAL; never oversell

- [ ] **Step 1: Write failing acceptance tests (spec A1–A8):**
  - **A1:** entry fills on T; stop would trigger on T → **no** exit fill on T
  - **A2:** after A1, T+1 still through stop → stop fills on T+1
  - **A3:** open beyond stop (`open=90`, `trigger=100`) → fill price `90`
  - **A4:** `open > trigger` but low reaches trigger → fill price = trigger
  - **A5:** eligible candle, SL and TP both qualify → only SL fills; `exitedBase` equals stop qty; TP not also filled
  - **A6:** TP respects limit-price protection (conservative sell rules; never worse than limit)
  - **A7:** partial entry → TP → more entry: always `exitedBase <= filledBase`; stop working qty decreases after TP
  - **A8:** exit attempt larger than protectedBase → clamped/rejected; position never negative
  - CONDITIONAL stop never fills

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement trigger/gap helpers + next-candle eligibility + OCO priority + refresh persistence of bracket mutations**

- [ ] **Step 4: Run — expect PASS** plus existing paper execution/refresh tests. **Independent task review required** (spec + quality).

- [ ] **Step 5: Commit**

```bash
git add functions/src/domain/paperTrading/execution.ts functions/src/domain/paperTrading/refresh.ts functions/src/domain/paperTrading/portfolio.ts functions/domain.paperTrading.execution.test.js
git commit -m "feat(paper): next-candle stop/TP execution with OCO invariants"
```

**Review note:** Task 4 (activation/OCO accounting) and Task 5 (execution) require independent reviewer subagents with elevated scrutiny on A1–A8 before proceeding.
---

### Task 6: Client exchange boundary + Open Trade Place

**Files:**
- Create: `src/data/submitSpotOrderPlan.ts`
- Create: `src/hooks/useSubmitSpotOrderPlan.ts`
- Modify: `src/hooks/queryKeys.ts` / `usePaperTradingMutations` invalidate as needed
- Modify: `src/components/setups/OpenTradeDialog.tsx`
- Modify: `src/components/setups/SetupsDesk.tsx` / page wiring if callbacks required
- Test: `src/data/submitSpotOrderPlan.test.ts`

**Interfaces:**
- Produces:
  - `submitSpotOrderPlan({ userId, exchange, setup, plan })`  
    - paper → `placePaperBracket`  
    - okx → `{ status: 'unsupported', reason: 'okx_preview_only' }`
  - Dialog: Place enabled iff `selected.venue === 'paper'` and `plan.ok`; badge “Paper”; on success call `onPlaced` / close; on error show Alert
  - Explicit props/callbacks only (no new context)

- [ ] **Step 1: Write failing unit test** for routing paper vs okx without calling network (inject place fn).

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement submit helper, hook, dialog Place wiring; keep manual CreateOrderDialog on paper desk unchanged**

- [ ] **Step 4: Run client tests + `pnpm typecheck`

- [ ] **Step 5: Commit**

```bash
git add src/data/submitSpotOrderPlan.ts src/data/submitSpotOrderPlan.test.ts src/hooks/useSubmitSpotOrderPlan.ts src/components/setups/OpenTradeDialog.tsx src/components/setups/SetupsDesk.tsx
git commit -m "feat(setups): Place submits paper brackets via exchange boundary"
```

---

### Task 7: Rules, desk visibility, verify

**Files:**
- Modify: `firestore.rules` — `paperBrackets/{id}` owner read, write false
- Modify: `src/components/paperTrading/PaperTradingDesk.tsx` (or orders table) — show CONDITIONAL status/role labels so persisted exits are visible
- Modify: `docs/open-trade-preview.md` — pointer to new spec for Place/Paper

- [ ] **Step 1: Add rules match for `paperBrackets`; minimal desk label for CONDITIONAL / STOP_MARKET**

- [ ] **Step 2: Run `pnpm verify` (or `pnpm typecheck && pnpm lint && pnpm test` + `pnpm --dir functions test`)**

- [ ] **Step 3: Commit**

```bash
git add firestore.rules src/components/paperTrading/PaperTradingDesk.tsx docs/open-trade-preview.md
git commit -m "feat(paper): expose bracket exits on desk and lock rules"
```

---

## Spec coverage checklist

| Spec requirement | Task |
| --- | --- |
| Add Paper exchange | 1 |
| Same Open Trade UI / Place | 6 |
| Persist full plan immediately | 3 |
| Entries active; exits conditional | 3–5 |
| Partial fills activate exits | 4–5 |
| OCO TP↔SL; no oversell | 4–5 |
| Cancel entry keeps protection | 4 |
| Stop trigger vs execution + gaps | 5 |
| No exit on entry candle; next closed candle eligibility | 5 |
| SL before TP on eligible candle; gap/open semantics | 5 |
| Acceptance A1–A8 | 5 (A7–A8 also 4) |
| Shared exchange boundary | 6 |
| Paper desk remains monitor | 7 |
| OKX still preview | 1, 6 |
