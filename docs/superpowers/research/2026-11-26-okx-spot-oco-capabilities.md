# OKX Spot OCO / algo order capabilities

**Date:** 2026-11-26  
**Scope:** Spot market (`BTC-USDT`-like pairs), not futures/swap positions  
**Primary sources:**

- [OKX API V5 docs](https://www.okx.com/docs-v5/en/)
- [OKX API V5 — Trading account / trade mode tricks](https://www.okx.com/docs-v5/trick_en/)
- Help: [How do I trade with different order types?](https://www.okx.com/en-us/help/how-do-i-trade-with-different-order-types) (also [non-regional](https://www.okx.com/help/how-do-i-trade-with-different-order-types))
- Help: [How do I place a TP/SL with Limit Order?](https://www.okx.com/en-us/help/how-do-i-place-a-take-profit-tp-stop-loss-sl-with-limit-order) (under Spot trading FAQ)

**Source note:** The requested URL `https://www.okx.com/en-eu/help/what-order-types-are-supported-on-okx` returns **404** (checked 2026-11-26). Closest official help covering OCO/TP/SL order types is the two articles above. Spot FAQ index: [FAQ — Spot trading](https://www.okx.com/en-us/help/section/faq-spot-trading).

---

## Executive summary

| Question                   | Spot answer (short)                                                                                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OCO on Spot?               | **Yes** — algo `ordType=oco` via Place algo order; UI also offers Conditional or OCO under TP/SL.                                                                                                                     |
| TP limit + SL market?      | **Yes via conditional TP** (`tpOrdPx` = limit, `slOrdPx=-1`). Resting **TP limit kind** (`tpOrdKind=limit`) is **banned on Spot for attached TP/SL** (error `51094`); Place-algo does not repeat that ban explicitly. |
| Multiple independent OCOs? | **Yes up to 100 TP/SL algo orders per instrument.** No exclusive inventory lock between them.                                                                                                                         |
| Balance reservation?       | **TP/SL does not freeze free margin/assets in advance.** Trigger algos similarly do not freeze.                                                                                                                       |
| One leg cancels other?     | **Yes** — help: if one is triggered and executed, the other is canceled. Cancel sources `36`/`37` document TP-limit ↔ SL coupling.                                                                                    |
| Partial fills?             | Post-trigger limit legs can partially fill; algo states include `partially_effective` / `partially_failed`. Help: limit after trigger may fill only partially.                                                        |
| Lot / min size?            | Per-instrument `lotSz`, `minSz`, `tickSz` from instruments APIs.                                                                                                                                                      |
| 4 OCOs as shared bracket?  | API allows 4 pending OCOs, but **does not** provide a shared reserved pool across them. Better alternatives below.                                                                                                    |

---

## 1. Does OKX Spot support OCO orders?

**Yes.**

- API: Place algo order accepts `ordType` = `oco` (“One-cancels-the-other order”), alongside `conditional`, `trigger`, `move_order_stop`, etc. Spot instruments are used in examples (`instId: BTC-USDT`, response `instType: SPOT`, `tdMode: cash`).  
  Source: [OKX API V5 — POST / Place algo order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)
- Help (product): TP/SL placement lets you “select Conditional or OCO (One-cancel-the-Other)”.  
  Source: [How do I trade with different order types?](https://www.okx.com/en-us/help/how-do-i-trade-with-different-order-types)
- Help (Spot FAQ): “Take Profit (TP) and Stop Loss (SL) are parts of One-Cancels-the-Other (OCO) order. … If one order is triggered and executed, the other order is automatically canceled.”  
  Source: [How do I place a TP/SL with Limit Order?](https://www.okx.com/en-us/help/how-do-i-place-a-take-profit-tp-stop-loss-sl-with-limit-order)

Spot trade mode for cash Spot (Spot mode / Futures mode Spot): `tdMode=cash`.  
Source: [Trade mode table](https://www.okx.com/docs-v5/trick_en/#order-management-trade-mode)

---

## 2. Exact OCO / algo parameters for TP limit + SL market

### Endpoint

`POST /api/v5/trade/order-algo`  
Source: [Place algo order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)

### Common request fields (Spot)

| Parameter       | Required    | Spot notes                                                                       |
| --------------- | ----------- | -------------------------------------------------------------------------------- |
| `instId`        | Yes         | e.g. `BTC-USDT`                                                                  |
| `tdMode`        | Yes         | `cash` for Spot in Spot/Futures mode; Multi-currency Spot uses `cross`           |
| `side`          | Yes         | `buy` / `sell`                                                                   |
| `ordType`       | Yes         | `oco`                                                                            |
| `sz`            | Conditional | Quantity; required unless futures/swap `closeFraction` (Spot uses `sz`)          |
| `algoClOrdId`   | No          | Client algo id ≤ 32 chars                                                        |
| `tgtCcy`        | No          | Documented for Spot **market buy `conditional`** only (`base_ccy` / `quote_ccy`) |
| `tradeQuoteCcy` | No          | Spot quote currency override                                                     |

### TP/SL parameters (shared by conditional / OCO)

| Parameter         | Role                                            |
| ----------------- | ----------------------------------------------- |
| `tpTriggerPx`     | Take-profit trigger                             |
| `tpTriggerPxType` | `last` (default) / `index` / `mark`             |
| `tpOrdPx`         | Order price after TP trigger; **`-1` = market** |
| `tpOrdKind`       | `condition` (default) or `limit`                |
| `slTriggerPx`     | Stop-loss trigger                               |
| `slTriggerPxType` | `last` (default) / `index` / `mark`             |
| `slOrdPx`         | Order price after SL trigger; **`-1` = market** |

Docs text for TP/SL: “Predefine the price you want the order to trigger a market order to execute immediately or it will place a limit order. **This type of order will not freeze your free margin in advance.**”  
Source: [Place algo order — Take Profit / Stop Loss Order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)

### Recommended Spot payload: TP limit execution + SL market

Interpretation: **when TP triggers, place a limit order; when SL triggers, place a market order** (both legs are still _conditional_ algo legs, not a resting TP-limit book order).

```json
{
  "instId": "BTC-USDT",
  "tdMode": "cash",
  "side": "sell",
  "ordType": "oco",
  "sz": "0.01",
  "tpTriggerPx": "120000",
  "tpTriggerPxType": "last",
  "tpOrdKind": "condition",
  "tpOrdPx": "119500",
  "slTriggerPx": "90000",
  "slTriggerPxType": "last",
  "slOrdPx": "-1"
}
```

- `tpOrdPx` ≠ `-1` → limit after TP trigger.
- `slOrdPx` = `-1` → market after SL trigger.  
  Source: [Place algo order — `tpOrdPx` / `slOrdPx`](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)

### Resting TP limit (`tpOrdKind=limit`) — Spot caution

- Place **order** with attached TP/SL: “You can't place TP limit orders in spot, margin, or options trading. Otherwise, error code **51094** will be thrown.”  
  Source: [Place order — attached TP/SL notes](https://www.okx.com/docs-v5/en/#order-book-trading-trade-post-place-order)
- Place **algo** still lists `tpOrdKind` = `condition` | `limit`, and response fields `linkedOrd` / `linkedAlgoOrd` describe “OCO order that contains the **TP limit** order,” but the explicit Spot ban (`51094`) is written under Place order attachAlgoOrds, not repeated under Place algo. Treat Spot **resting** TP-limit OCO as **not confirmed safe**; prefer `tpOrdKind=condition` + limit `tpOrdPx` for Spot.

### Note on `conditional` vs `oco`

“When placing net TP/SL order (`ordType=conditional`) and both take-profit and stop-loss parameters are sent, **only stop-loss logic will be performed and take-profit logic will be ignored.**”  
→ For both TP and SL, use **`ordType=oco`**, not `conditional`.  
Source: [Place algo order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)

---

## 3. Can you place multiple independent OCO pairs on Spot?

**Yes, within pending algo limits.**

Exchange-level pending algo caps:

- **TP/SL order: 100 per instrument**
- Trigger: 500; Trailing: 50; Iceberg: 100; TWAP: 20

Triggered child limit/market orders also count toward the **500 pending orders per symbol** bucket (TP/SL-triggered orders are listed under that rule).  
Source: [General Info — pending order / algo limits](https://www.okx.com/docs-v5/en/#overview-production-trading-services)

So **four** independent Spot OCOs on `BTC-USDT` are within documented caps. Each is a separate `algoId`; there is **no** documented “shared bracket” or exclusive quantity lock across those four.

---

## 4. Quantity reservation / available balance behavior

| Behavior                   | What docs say                                                                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TP/SL / OCO pending        | **Does not freeze free margin in advance.**                                                                                                                                    |
| Trigger algo pending       | **Does not freeze assets** when placed. When triggered, if balance &lt; order amount, system places based on **current balance**. Trigger applicable to **SPOT**/FUTURES/SWAP. |
| Ordinary open book orders  | Appear in `frozenBal` / `ordFrozen` (margin frozen for open orders).                                                                                                           |
| Spot market buy (ordinary) | Quote is reserved/frozen with an **extra 5%** for risk check (Place order `ordType=market` note — ordinary orders, not algo TP/SL).                                            |

Sources:

- [Place algo — TP/SL freeze note](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)
- [Place algo — Trigger Order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)
- [Get balance — `availBal` / `frozenBal` / `ordFrozen`](https://www.okx.com/docs-v5/en/#trading-account-rest-api-get-balance)
- [Place order — market 5% freeze](https://www.okx.com/docs-v5/en/#order-book-trading-trade-post-place-order)

**Implication for multiple Spot OCOs:** overlapping sell OCOs on the same base can all remain `live` against the same free balance. At trigger time, insufficient balance can yield `order_failed` / `partially_failed` (algo `failCode`, e.g. examples cite `51008`). Docs do **not** describe exclusive reservation of `sz` across concurrent OCOs.

---

## 5. Trigger conditions and cancellation when one leg fills

### Trigger semantics

- TP/SL: trigger price activates placement of the configured market or limit order.  
  Help: trigger price ≠ guaranteed execution price; after trigger, market may slip; limit may not fill.  
  Sources: [Place algo TP/SL](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order), [Order types FAQ — trigger vs order vs execution price](https://www.okx.com/en-us/help/how-do-i-trade-with-different-order-types)
- Help OCO definition: if one order is **triggered and executed**, the other is **automatically canceled**.  
  Source: [TP/SL with Limit Order](https://www.okx.com/en-us/help/how-do-i-place-a-take-profit-tp-stop-loss-sl-with-limit-order)
- Algo response `actualSide`: `tp` or `sl` — “Only applicable to oco order and conditional order.”  
  Source: [GET / Algo order details](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-get-algo-order-details)

### Cancel coupling (orders channel `cancelSource`)

| Code | Meaning                                                                            |
| ---- | ---------------------------------------------------------------------------------- |
| `36` | TP limit order canceled because corresponding SL was **triggered**                 |
| `37` | TP limit order canceled because corresponding SL was **canceled**                  |
| `21` | TP/SL canceled because the **position** had been closed (futures-oriented wording) |

Source: [WS / Order channel — cancelSource](https://www.okx.com/docs-v5/en/#order-book-trading-trade-ws-order-channel)

`linkedOrd` / `linkedAlgoOrd` link the TP-limit leg and SL leg for OCO that uses TP limit.  
Source: [Algo order details — `linkedOrd`](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-get-algo-order-details)

**Docs gap:** Official text emphasizes cancel after the other leg is **triggered and executed** (help) or when SL **triggers** / is canceled (cancelSource `36`/`37` for TP-limit case). Behavior if a **post-trigger TP limit sits partially filled** while SL later triggers is not specified beyond partial-fill help (see §6).

---

## 6. Partial execution behavior

Documented facts:

1. After TP/SL trigger, a **limit** child “may not be filled, or may only be **partially filled**.”  
   Source: [Why was my TP/SL Order triggered but not filled…](https://www.okx.com/en-us/help/how-do-i-trade-with-different-order-types)
2. Algo states include `live`, `pause`, `partially_effective`, `effective`, `canceled`, `order_failed`, `partially_failed`.  
   Source: [Algo order details — `state`](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-get-algo-order-details)
3. Ordinary book orders: `partially_filled` is a live state; IOC can leave non-zero `accFillSz` when canceled.  
   Source: [Order details — `state`](https://www.okx.com/docs-v5/en/#order-book-trading-trade-get-order-details)
4. Trigger with insufficient balance: places based on **current** balance (implies undersized / partial placement possible at trigger).  
   Source: [Place algo — Trigger Order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)

**Not fully specified in primary docs:** whether a partially filled OCO TP-limit child still cancels the SL for the **unfilled** remainder, or only after full fill. Product help says cancel when the other is “triggered and **executed**,” which is ambiguous for partial execution—treat as a **risk to verify on demo** before relying on it for multi-TP brackets.

---

## 7. Minimum quantity / lot size constraints

From instruments (Spot/Margin: quantities in **base currency**):

| Field          | Meaning                                            |
| -------------- | -------------------------------------------------- |
| `lotSz`        | Lot size (base)                                    |
| `minSz`        | Minimum order size (base)                          |
| `tickSz`       | Price tick                                         |
| `maxLmtSz`     | Max single limit order (base)                      |
| `maxMktSz`     | Max single market order (**USDT** for Spot/Margin) |
| `maxTriggerSz` | Max single trigger order (base)                    |

Sources:

- [GET / Account instruments](https://www.okx.com/docs-v5/en/#trading-account-rest-api-get-instruments) (and public instruments in trading tricks: [Instrument configuration](https://www.okx.com/docs-v5/trick_en/#instrument-configuration) → `GET /api/v5/public/instruments`)

Amend failures include `newSz` not a multiple of `lotSz`.  
Source: [Amend order — `cxlOnFail`](https://www.okx.com/docs-v5/en/#order-book-trading-trade-post-amend-order)

There is **no** separate published “OCO-only” min size; OCO `sz` must satisfy the instrument’s Spot size rules when the child order is placed.

---

## 8. Alternatives if four independent OCOs are a poor fit

Context: a ladder of several TPs + one shared stop needs **shared inventory**, not four independently free OCOs (which do not reserve and can oversell / race).

### What Spot / attached TP **does not** support

- Attached “split TPs” with **multiple TP + cost-price SL** on Spot/Margin → error **51077**.
- Attached TP **limit** kind on Spot/Margin/Options → **51094**.
- Split TPs are **one-way** only: cannot set both `tp*` and `sl*` in the same split attachment (**51076**).  
  Source: [Place order — attached TP/SL / split TPs](https://www.okx.com/docs-v5/en/#order-book-trading-trade-post-place-order)

### Supported / practical arrangements

| Arrangement                                        | Spot viability            | Notes                                                                                                                                                                                |
| -------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. One OCO per filled slice** (client-managed)   | Good                      | As each entry (or TP tranche) fills, place/amend one OCO for that `sz`. Amend via `POST /api/v5/trade/amend-algos` (Stop/Trigger supported; TP/SL amend fields `newTp*` / `newSl*`). |
| **B. N conditional TP + 1 conditional SL**         | Allowed as separate algos | **No** automatic OCO between them; client must cancel siblings on fill. Cap: 100 TP/SL per instrument.                                                                               |
| **C. N independent OCOs** (each TP+SL, split size) | API-allowed               | No shared freeze; duplicate SLs can all fire against same free balance—**unsafe** without client inventory accounting.                                                               |
| **D. Parent limit + attached TP/SL**               | Partial                   | Attached algo activates only after parent fill; Spot cannot use TP-limit kind / multi TP+cost SL as above. Independent TP/SL without parent: use Place algo.                         |
| **E. Trigger orders**                              | Spot yes                  | No freeze; underfunded trigger places on available balance. Not OCO by itself.                                                                                                       |
| **F. Futures/swap `closeFraction=1` OCO**          | **Not Spot**              | Full-position close TPSL; only FUTURES/SWAP; one pending full-close TPSL per position.                                                                                               |

Sources: [Place algo](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order), [Amend algo](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-amend-algo-order), [Place order attached TP/SL](https://www.okx.com/docs-v5/en/#order-book-trading-trade-post-place-order), [Help — product differences](https://www.okx.com/en-us/help/how-do-i-trade-with-different-order-types)

**Best fit for a multi-TP Spot bracket:** treat OKX as **slice OCOs + client OCO pool** (amend/cancel remaining SL as TPs fill), not “fire four static OCOs and trust the venue to share inventory.”

---

## 9. Relevant API endpoints

### Algo lifecycle

| Action                               | Method | Path                                                                              |
| ------------------------------------ | ------ | --------------------------------------------------------------------------------- |
| Place                                | `POST` | `/api/v5/trade/order-algo`                                                        |
| Cancel (≤10 per request)             | `POST` | `/api/v5/trade/cancel-algos`                                                      |
| Amend (Stop + Trigger; TP/SL fields) | `POST` | `/api/v5/trade/amend-algos`                                                       |
| Details                              | `GET`  | `/api/v5/trade/order-algo`                                                        |
| Pending list                         | `GET`  | `/api/v5/trade/orders-algo-pending` (`ordType` can be `oco` or `conditional,oco`) |
| History (3 months)                   | `GET`  | `/api/v5/trade/orders-algo-history`                                               |
| WS                                   |        | Algo orders channel; Advance algo orders channel                                  |

Source: [Algo Trading TOC / endpoints](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading)

Rate limit (place/cancel/amend/details/list): **20 / 2s** (place also notes copy-trading lead exception).

### Child orders & fills

| Action                   | Method | Path                                                                           |
| ------------------------ | ------ | ------------------------------------------------------------------------------ |
| Order details            | `GET`  | `/api/v5/trade/order`                                                          |
| Pending orders           | `GET`  | `/api/v5/trade/orders-pending`                                                 |
| Order history            | `GET`  | `/api/v5/trade/orders-history` (and archive variants in TOC)                   |
| Fills (last 3 days)      | `GET`  | `/api/v5/trade/fills`                                                          |
| Fills history (3 months) | `GET`  | `/api/v5/trade/fills-history`                                                  |
| WS                       |        | Orders channel (`source` `7` = normal order from TP/SL); Fills channel (VIP4+) |

Sources: [Trade REST](https://www.okx.com/docs-v5/en/#order-book-trading-trade), [Fills](https://www.okx.com/docs-v5/en/#order-book-trading-trade-get-transaction-details-last-3-days)

Order `source` values include `7`: “The normal order triggered by the TP/SL order.”  
Source: [Order details — `source`](https://www.okx.com/docs-v5/en/#order-book-trading-trade-get-order-details)

### Instruments / balance

| Action         | Path                                                                  |
| -------------- | --------------------------------------------------------------------- |
| Lot/min/tick   | `GET /api/v5/public/instruments` or `GET /api/v5/account/instruments` |
| Balances       | `GET /api/v5/account/balance`                                         |
| Max avail size | `GET /api/v5/account/max-avail-size` (example Spot: `tdMode=cash`)    |

---

## 10. Spot-specific limitations vs margin / futures

| Topic                                | Spot                                                      | Margin / Futures / Swap                                               |
| ------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------------------- |
| `tdMode`                             | Typically `cash` (Spot mode); Multi-ccy Spot uses `cross` | `cross` / `isolated`; futures also `posSide`                          |
| OCO / conditional                    | Supported as algos                                        | Supported; futures add `closeFraction`, `reduceOnly`, `cxlOnClosePos` |
| `closeFraction=1` full-close TPSL    | **No** (FUTURES/SWAP only)                                | Yes (with constraints; not Portfolio Margin)                          |
| Attached TP `tpOrdKind=limit`        | **Not** on Spot (51094)                                   | Not on margin/options either; futures/swap use cases differ           |
| Multi TP + cost-price SL (split)     | **Not** (51077)                                           | Futures/swap oriented                                                 |
| TP/SL trigger ratios                 | N/A for Spot attach                                       | `tpTriggerRatio` / `slTriggerRatio` **only FUTURES/SWAP**             |
| Trigger `triggerPxType`              | Trigger docs: **`last` is the only option for SPOT**      | `last` / `index` / `mark`                                             |
| Chase as `ordType` / trigger advance | Chase **only FUTURES and SWAP**                           | Supported                                                             |
| Position-linked `cxlOnClosePos`      | N/A wording: Futures mode / Multi-currency                | Applicable there                                                      |
| Scaled order (help)                  | Not the futures “Scaled order” product                    | Futures-only in help article                                          |
| Pending TP/SL cap                    | 100 / instrument (same table)                             | Same algo caps                                                        |

Sources: [Place algo](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order), [Place order attached notes](https://www.okx.com/docs-v5/en/#order-book-trading-trade-post-place-order), [Trade mode](https://www.okx.com/docs-v5/trick_en/#order-management-trade-mode), [Help — product availability](https://www.okx.com/en-us/help/how-do-i-trade-with-different-order-types)

Help explicitly: “Spot, margin, perpetual futures, expiry futures, and options may support different order types… If an order type isn't displayed, it may not be supported for the selected product.”

---

## Regional API domains (operational)

Docs warn: US/AU → `us.okx.com`; EU → `eea.okx.com`; `openapi.okx.com` may not work for those regions.  
Source: [OKX API V5 — Important regional domain note](https://www.okx.com/docs-v5/en/)

---

## Open gaps (not answered by primary docs)

1. Exact cancel/resize of SL when an OCO **TP limit child is only partially filled**.
2. Whether Place-algo `tpOrdKind=limit` on Spot is accepted despite Place-order `51094` (demo verification needed).
3. Whether concurrent OCOs’ `sz` is validated against free balance at **place** time or only at **trigger** (freeze text implies little/no place-time lock for TP/SL).
4. Original help slug `what-order-types-are-supported-on-okx` appears retired (404).

---

## Sources checklist

1. https://www.okx.com/docs-v5/en/ — Algo Trading (place/cancel/amend/details/list/history), Trade (place/order/fills), General Info limits, Account balance/instruments
2. https://www.okx.com/docs-v5/trick_en/ — Trade mode (`cash` for Spot)
3. https://www.okx.com/en-us/help/how-do-i-trade-with-different-order-types — OCO UI, partial fill after trigger, product differences
4. https://www.okx.com/en-us/help/how-do-i-place-a-take-profit-tp-stop-loss-sl-with-limit-order — OCO definition (one triggered & executed → other canceled)
5. https://www.okx.com/en-eu/help/what-order-types-are-supported-on-okx — **404 as of 2026-11-26**
