# OKX Spot — preview boundary and OCO notes

**Date:** 2026-11-26  
**Scope:** Documentation only. This repo has **no live OKX adapter**, no CCXT, and no API credentials.

Full primary-source write-up: [`2026-11-26-okx-spot-oco-capabilities.md`](./2026-11-26-okx-spot-oco-capabilities.md) (from [Research OKX Spot OCO docs](b4b42b6c-bb18-44ee-8459-11c15bad29a6)).

## Project boundary (authoritative)

- OKX exchange docs are stored as `venue: 'okx'`, `mode: 'preview'`.
- `submitSpotOrderPlan` returns `{ status: 'unsupported', reason: 'okx_preview_only' }`.
- Approved Paper design (`docs/superpowers/specs/2026-11-26-paper-bracket-orders-design.md`) lists live OKX signing / keys as a non-goal.
- **Paper simulation must not be claimed as live OKX compatibility.**

## Docs-only findings (not exercised by this codebase)

From OKX API V5 Place algo order + Spot help (see full research for citations):

- Spot supports algo `ordType=oco` with `tdMode=cash`.
- TP limit + SL market is expressible as `tpOrdPx=<limit>`, `slOrdPx=-1` with `tpOrdKind=condition`.
- Resting attached TP-limit (`tpOrdKind=limit` / attachAlgo) is **banned on Spot** (error `51094` under Place order).
- Multiple TP/SL algos per instrument are allowed (docs: up to 100), but **TP/SL does not freeze free assets in advance** — four independent OCOs are **not** a shared reserved bracket.
- Requested help URL `…/en-eu/help/what-order-types-are-supported-on-okx` is **404**; use the help articles linked in the full research note.

## Still unverified without a live adapter

- Real balance / oversell behavior when several Spot OCOs target the same inventory.
- Production partial-fill and cancel-ack semantics under concurrent amend.
- Lot/min size rejection paths end-to-end with credentials.

Paper’s **shared OCO pool** (one remaining position, one stop, N reduce-only TPs) is intentional simulation. It is **not** the same as placing four independent OKX OCOs.

## Implication for Paper hardening

Harden Paper accounting and protection status against **Paper’s** authoritative ledger. Keep OKX preview-only; do not encode live OKX order placement.
