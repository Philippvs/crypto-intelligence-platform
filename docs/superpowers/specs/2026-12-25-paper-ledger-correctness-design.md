# Paper ledger correctness and stop warning — design

**Why:** Paper results are the basis for judging setups, so a refresh must not skip history, lose
reservations, or report success for work it did not finish.

## Decisions

- **Catch-up:** a refresh starts at the oldest open order (or the saved cursor, whichever is later)
  and pages through closed 15m candles until it reaches the present. No fixed lookback. Processing
  stops after 200 s; the result is then "incomplete" and names the point reached. The next refresh
  continues from there.
- **Concurrency:** create, cancel, place, settings and taking the refresh lock each run in one
  Firestore transaction. While a refresh holds the lock, changes are rejected with a readable message.
- **Failed commit:** a failed write aborts the refresh. In-memory cash is never saved on its own.
- **Cancel:** stop and take-profit orders of a bracket cannot be cancelled individually. Cancelling
  the last unfilled entry of a bracket cancels the bracket and its conditional exits.
- **Errors:** a rejected order keeps the dialog open and shows the reason. Failed cancels and
  settings changes show an alert.
- **Stop warning:** Setups rows and the Open trade dialog warn when spot is at or beyond the stop.
  Placing stays possible. Without a current price the dialog says the check was not possible.
- **Existing trades:** Setups rows show the state of Paper trades placed from that setup (open buys,
  in position) and mark setups whose entry zone overlaps a trade of another setup on the same asset.
  The Open trade dialog repeats this as a warning. Placing stays possible. Manual orders have no
  setup and are not considered.

## Approaches

| Approach                                        | Trade-off                                | Decision   |
| ----------------------------------------------- | ---------------------------------------- | ---------- |
| Reject changes while a refresh holds the lock   | User retries after a few seconds; simple | **Chosen** |
| Merge concurrent changes into a running refresh | No retry, but needs delta accounting     | Rejected   |
| Scheduled background refresh to keep gaps small | Hides the gap instead of closing it      | Rejected   |

## Non-goals

- Manual "close position" for brackets, scheduled refresh, performance analytics, live OKX.
