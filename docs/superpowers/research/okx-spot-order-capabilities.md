# OKX API V5 — Spot OCO order capabilities

**Date:** 2026-11-26  
**Primary source:** [OKX API V5 (English)](https://www.okx.com/docs-v5/en/)  
**Cross-check only (not copied without re-verification):** [`2026-11-26-okx-spot-oco-capabilities.md`](./2026-11-26-okx-spot-oco-capabilities.md), [`2026-11-26-okx-spot-preview-and-oco-notes.md`](./2026-11-26-okx-spot-preview-and-oco-notes.md)

**Method:** Official OKX API V5 documentation (`www.okx.com/docs-v5/en/`, `docs-v5/trick_en/`) and OKX Help articles. Error codes `51076`–`51094` confirmed from Place order notes on global docs; full REST error table mirrored on regional doc hosts (same V5 content tree).

---

## Executive answer — four Spot OCOs (25% each, shared SL 57000 market, distinct TP limits)

Task rule: answer **YES** only if the **exact BTC strategy** (including no oversell of unacquired base, aggregate exits ≤ acquired BTC, coherent remaining protection) is verified on OKX Spot. Otherwise **NO** or **UNVERIFIED**.

| Question                                                                                                                                               | Verified answer                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Can the API accept **four separate** Spot OCO algos (`ordType=oco`, `tdMode=cash`, base `sz`, condition TP limit + `slOrdPx=-1`), within pending caps? | **Documented as placeable** (≤100 TP/SL algos per instrument). Not Demo-tested in this repo.                                                                                                                |
| Does OKX treat those four as **one coordinated bracket** (shared reserved inventory, cancel siblings across OCOs when one TP fills)?                   | **NO** — not documented. OCO coupling is **within one algo** only. TP/SL **does not freeze** free margin. Cross-OCO balance / oversell behavior: **UNVERIFIED**.                                            |
| **Can this exact BTC strategy** be placed on OKX Spot **using** four separate OCOs as a faithful execution of the strategy?                            | **UNVERIFIED** — docs support independent OCO placement and the TP/SL parameter shape, but do not verify strategy inventory semantics. Do **not** mark the combination `SUPPORTED` / executable in preview. |

**Product implication:** preview must not claim four-OCO as executable. Prefer `UNVERIFIED` or `UNSUPPORTED` for strategy-faithful placement (product choice). Keep Paper’s shared OCO pool separate. No silent independent TP/SL fallback.

---

## A. Standard Spot OCO — `POST /api/v5/trade/order-algo`

### Endpoint

| Item          | Value                                                                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Method / path | `POST /api/v5/trade/order-algo`                                                                                               |
| Docs          | [Algo Trading — POST Place algo order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order) |
| Rate limit    | 20 requests / 2s (per endpoint header)                                                                                        |

### Distinguished from `POST /api/v5/trade/order` (attached / split TP)

| Mechanism                   | Endpoint                                      | When it applies                                                                               |
| --------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Independent TP/SL / OCO** | `POST /api/v5/trade/order-algo`               | TP/SL not tied to a parent book order; docs direct users here when not attaching to a parent. |
| **Attached TP/SL**          | `POST /api/v5/trade/order` → `attachAlgoOrds` | Active only after parent fills; **split TPs** rules and errors `51076`–`51094` apply here.    |
| **Split TPs**               | `attachAlgoOrds` on Place order only          | Multi-TP on **one parent**; not the same as N separate algo OCOs.                             |

Source (independence vs attach): [Place order — TP/SL notes](https://www.okx.com/docs-v5/en/#order-book-trading-trade-post-place-order) — _"For TP/SL orders independent of a parent order, use POST /api/v5/trade/order-algo."_

### Verified Spot OCO parameter set (sell BTC, TP limit after trigger, SL market)

Docs model: predefine trigger; on trigger, place **market** (`-1`) or **limit** (`tpOrdPx` / `slOrdPx`). TP/SL **does not freeze free margin in advance**.

| Parameter         | Example / value                     | Spot notes (official)                                                                                                                     |
| ----------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `instId`          | `BTC-USDT`                          | Required                                                                                                                                  |
| `tdMode`          | `cash`                              | Spot in Spot/Futures mode ([trade mode trick](https://www.okx.com/docs-v5/trick_en/#order-management-trade-mode))                         |
| `side`            | `sell`                              | Required                                                                                                                                  |
| `ordType`         | `oco`                               | `oco` = one-cancels-the-other ([Place algo order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)) |
| `sz`              | e.g. `0.25`                         | Base BTC for Spot limit-style sizing; `closeFraction` **not** for Spot (Futures/Swap only)                                                |
| `tpTriggerPx`     | ladder price                        | Required if TP leg used                                                                                                                   |
| `tpTriggerPxType` | `last` (default) / `index` / `mark` |                                                                                                                                           |
| `tpOrdKind`       | `condition` (default)               | `condition` \| `limit` — see § unsupported                                                                                                |
| `tpOrdPx`         | e.g. `65000`                        | Limit **execution** price after TP trigger; `-1` = market                                                                                 |
| `slTriggerPx`     | e.g. `57000`                        | Required if SL leg used                                                                                                                   |
| `slTriggerPxType` | `last` (default)                    |                                                                                                                                           |
| `slOrdPx`         | `-1`                                | Market after SL trigger                                                                                                                   |

**Illustrative payload (not live-tested):**

```json
{
  "instId": "BTC-USDT",
  "tdMode": "cash",
  "side": "sell",
  "ordType": "oco",
  "sz": "0.25",
  "tpTriggerPx": "70000",
  "tpTriggerPxType": "last",
  "tpOrdKind": "condition",
  "tpOrdPx": "69500",
  "slTriggerPx": "57000",
  "slTriggerPxType": "last",
  "slOrdPx": "-1"
}
```

### `ordType=conditional` vs `oco`

If both TP and SL are sent on `ordType=conditional`, **only SL runs; TP is ignored**. Use **`oco`** for paired TP+SL.

Source: [Place algo order — Take Profit / Stop Loss Order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)

### Product help (OCO semantics)

OCO: if one order is triggered and executed, the other is canceled.

Source: [How do I place a TP/SL with Limit Order?](https://www.okx.com/en-us/help/how-do-i-place-a-take-profit-tp-stop-loss-sl-with-limit-order)

---

## B. Multiple simultaneous Spot OCOs (e.g. 4 × 25%, same SL, different TP limits)

| Topic                               | Official position                                                                                                              | Source                                                                                                                                                                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Count limit**                     | Up to **100 TP/SL algo orders per instrument** (includes OCO)                                                                  | [General Info — Production Trading Services](https://www.okx.com/docs-v5/en/#overview-production-trading-services)                                                                                                                                 |
| **Four OCOs on Spot**               | Allowed within cap; each response has its own `algoId`                                                                         | Same + Place algo list/history                                                                                                                                                                                                                     |
| **Same SL price on all**            | No doc forbidding identical `slTriggerPx` across **separate** algos                                                            | **UNVERIFIED** production validation                                                                                                                                                                                                               |
| **Different TP limits**             | No doc forbidding different `tpOrdPx` / triggers per **separate** algo                                                         | —                                                                                                                                                                                                                                                  |
| **Sibling cancel across OCOs**      | **No** — cancel coupling (`cancelSource` `36`/`37`, `linkedOrd`) applies to **one** OCO (especially TP-**limit** kind linkage) | [WS Order channel — `cancelSource`](https://www.okx.com/docs-v5/en/#order-book-trading-trade-ws-order-channel), algo `linkedOrd`                                                                                                                   |
| **BTC reservation**                 | TP/SL algos **do not freeze** assets in advance; trigger orders similarly **do not freeze** at place time                      | [Place algo — TP/SL freeze note](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order), [Trigger Order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)                    |
| **Partial TP after trigger**        | Post-trigger limit may **partially fill**; algo states include `partially_effective`, `partially_failed`                       | Help: [different order types — TP/SL not filled](https://www.okx.com/en-us/help/how-do-i-trade-with-different-order-types); [Algo order details — `state`](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-get-algo-order-details) |
| **Insufficient balance at trigger** | Trigger path: order sized from **current balance** if below requested                                                          | Place algo — Trigger Order                                                                                                                                                                                                                         |
| **Oversell risk**                   | Overlapping sell OCO `sz` on same free balance is **not** prevented by documented reservation                                  | Inference from no-freeze + trigger balance rule — **treat as operational risk**                                                                                                                                                                    |

---

## C. Error codes — exact scope (`51076`, `51077`, `51083`, `51090`, `51094`)

**Rule used in this doc:** These codes are quoted **only** where OKX ties them to a mechanism. **Split-TP / Place-order attach restrictions are not applied to standalone `order-algo` OCO** unless the same text appears under Place algo (it does not for `51094`).

| Code      | Official message (abridged)                                                                                | **Documented scope**                                                                                                                                                          | Applies to standalone Spot `order-algo` OCO?                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **51076** | Split TPs: cannot set both `slTriggerPx&slOrdPx` and `tpTriggerPx&tpOrdPx` on **same** split-TP attachment | [Place order — attached split TPs §4](https://www.okx.com/docs-v5/en/#order-book-trading-trade-post-place-order)                                                              | **No** — split TP / attach context only                                                                                                                |
| **51077** | Setting **multiple TP and cost-price SL** isn’t supported for **spot and margin**                          | Same Place order notes                                                                                                                                                        | **No** — multi-TP + cost-price SL on **one parent** attach; not four separate OCOs                                                                     |
| **51083** | Total size of split TPs attached must equal **parent order** size                                          | Same Place order notes                                                                                                                                                        | **No** — attach split TPs only                                                                                                                         |
| **51090** | You can't modify the **amount** of an SL order placed with a **TP limit** order                            | REST API error table ([Error Code](https://www.okx.com/docs-v5/en/#error-code); same codes on regional doc hosts per [regional domain note](https://www.okx.com/docs-v5/en/)) | **No** for place — **amend** of linked SL after **TP limit** OCO pattern; not cited for initial `order-algo` place                                     |
| **51094** | You can't place **TP limit orders** in spot, margin, or options                                            | Place order notes + error table                                                                                                                                               | **Place order / `tpOrdKind=limit` attach** — **UNVERIFIED** for `POST order-algo` with `tpOrdKind=limit` on Spot (51094 not repeated under Place algo) |

**Related (not requested but adjacent):** `51089` (empty split-TP size), `51091`–`51093` (split-TP consistency) — all under Place order split-TP bullets, same section as above.

---

## 1. Verified supported combinations (Spot)

| Combination                                                                 | Notes                                                                                                     |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `ordType=oco` + `tdMode=cash` + `BTC-USDT`                                  | Algo OCO on Spot instruments                                                                              |
| Sell OCO with explicit base `sz`                                            | `sz` required (Spot; no `closeFraction`)                                                                  |
| TP: trigger + **limit execution** (`tpOrdKind=condition`, `tpOrdPx` ≠ `-1`) | Post-trigger limit child                                                                                  |
| SL: trigger + **market** (`slOrdPx=-1`)                                     | Documented for TP/SL legs                                                                                 |
| Up to **100** concurrent TP/SL algos (including OCO) per `instId`           | General Info caps                                                                                         |
| Amend algos (`POST /api/v5/trade/amend-algos`) with `newTp*` / `newSl*`     | [Amend algo order](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-amend-algo-order) |
| Cancel up to 10 algos per `POST /api/v5/trade/cancel-algos`                 | Algo Trading TOC                                                                                          |
| TP/SL trigger → child order `source=7`                                      | [Order details — `source`](https://www.okx.com/docs-v5/en/#order-book-trading-trade-get-order-details)    |

---

## 2. Unsupported or not documented (Spot)

| Combination                                                              | Evidence                                                                                                                                  |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Split TPs + full OCO (TP+SL) on **one** Spot parent via `attachAlgoOrds` | `51076` on Place order                                                                                                                    |
| Multi-TP + cost-price SL on Spot **attach**                              | `51077`                                                                                                                                   |
| Attached **`tpOrdKind=limit`** (resting TP limit) on Spot                | `51094` on Place order                                                                                                                    |
| `ordType=conditional` with **both** TP and SL (only SL runs)             | Place algo warning                                                                                                                        |
| `closeFraction=1` full-position OCO                                      | Futures/Swap only ([Place algo — `closeFraction`](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading-post-place-algo-order)) |
| `chase` as algo `ordType` on Spot                                        | FUTURES/SWAP only                                                                                                                         |
| Cross-OCO automatic cancel when **another** OCO’s TP fills               | Not in API/help — **UNVERIFIED**                                                                                                          |
| Exclusive per-OCO BTC **freeze** at place time                           | Docs state TP/SL does not freeze in advance                                                                                               |
| `tpOrdKind=limit` on Spot via **order-algo**                             | **UNVERIFIED** (51094 explicit only on Place order)                                                                                       |

---

## 3. API endpoints and parameters (reference)

### Algo lifecycle

| Action    | Method | Path                                                                       |
| --------- | ------ | -------------------------------------------------------------------------- |
| Place OCO | `POST` | `/api/v5/trade/order-algo`                                                 |
| Cancel    | `POST` | `/api/v5/trade/cancel-algos`                                               |
| Amend     | `POST` | `/api/v5/trade/amend-algos`                                                |
| Details   | `GET`  | `/api/v5/trade/order-algo`                                                 |
| Pending   | `GET`  | `/api/v5/trade/orders-algo-pending` (`ordType` `oco` or `conditional,oco`) |
| History   | `GET`  | `/api/v5/trade/orders-algo-history`                                        |

TOC: [Algo Trading](https://www.okx.com/docs-v5/en/#order-book-trading-algo-trading)

### Child orders after trigger

| Action            | Path                                                 |
| ----------------- | ---------------------------------------------------- |
| Order details     | `GET /api/v5/trade/order`                            |
| Pending / history | `GET /api/v5/trade/orders-pending`, `orders-history` |
| Fills             | `GET /api/v5/trade/fills`                            |

### Instrument / balance

| Need                                       | Path                                                                  |
| ------------------------------------------ | --------------------------------------------------------------------- |
| `lotSz`, `minSz`, `tickSz`, `maxTriggerSz` | `GET /api/v5/public/instruments` or `GET /api/v5/account/instruments` |
| Balances                                   | `GET /api/v5/account/balance`                                         |
| Max size                                   | `GET /api/v5/account/max-avail-size` (`tdMode=cash` for Spot)         |

---

## 4. Error codes (summary table)

See §C for scoped definitions. Inline definitions for split-TP family: [Place order — TP/SL / split TPs](https://www.okx.com/docs-v5/en/#order-book-trading-trade-post-place-order). Full REST list: [Error Code](https://www.okx.com/docs-v5/en/#error-code) (V5 doc tree; codes `51076`–`51094` align with Place order text).

---

## 5. Account mode and regional restrictions

| Topic                                        | Detail                                                            | Source                                                                          |
| -------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Spot trade mode                              | `tdMode=cash` (Spot/Futures mode Spot leg)                        | [Trade mode](https://www.okx.com/docs-v5/trick_en/#order-management-trade-mode) |
| Multi-currency margin Spot                   | Docs note Spot may use `cross` in some modes                      | Place algo `tdMode` table                                                       |
| `cxlOnClosePos` / `reduceOnly` on TP/SL algo | Position-linked; Futures/Multi-ccy oriented                       | Place algo TP/SL params                                                         |
| Regional API hosts                           | US/AU → `us.okx.com`; EU → `eea.okx.com`; use matching docs host  | [Regional API domain](https://www.okx.com/docs-v5/en/)                          |
| `tradeQuoteCcy`                              | Required in some countries or `51000`                             | Place order notes                                                               |
| Help article availability                    | _"Not all products mentioned are available in all jurisdictions"_ | Help TP/SL article                                                              |

---

## 6. Outstanding uncertainties

1. **Place-time validation** — whether four sell OCOs totalling 100% BTC are rejected when free balance &lt; sum of `sz` (freeze text suggests little enforcement at place).
2. **`tpOrdKind=limit`** on Spot `POST order-algo` — `51094` only documented on Place order attach.
3. **Partial TP limit fill** — whether the sibling SL in the **same** OCO remains for unfilled remainder after help’s “triggered and executed” wording.
4. **Concurrent SL triggers** — behavior if price gaps through multiple identical `slTriggerPx` algos with overlapping inventory.
5. **Live lot/min rejection** — must use per-instrument `minSz` / `lotSz` from instruments API; no OCO-specific minimum published.

---

## 7. Four-OCO configuration — possible?

| Layer                                                                        | Answer                                                                                                                             |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **API placement of four independent `oco` algos**                            | Documented as within pending caps (≤100 TP/SL per instrument). Demo acceptance: not exercised.                                     |
| **Product semantics (shared stop, reserved size, cross-OCO sibling cancel)** | **No documented support** — client inventory accounting would be required if ever used.                                            |
| **Exact BTC strategy via four static OCOs**                                  | **UNVERIFIED** (see executive answer). Do not claim `SUPPORTED` in preview.                                                        |
| **Recommended interpretation for BTC ladder + one stop**                     | Keep Paper shared OCO pool for simulation; OKX preview must surface the limitation — not four static OCOs presented as executable. |

---

## Sources checklist

1. https://www.okx.com/docs-v5/en/ — Place algo order, Place order, General Info limits, Order/Algo details, WS order `cancelSource`, Error Code
2. https://www.okx.com/docs-v5/trick_en/#order-management-trade-mode
3. https://www.okx.com/en-us/help/how-do-i-place-a-take-profit-tp-stop-loss-sl-with-limit-order
4. https://www.okx.com/en-us/help/how-do-i-trade-with-different-order-types
