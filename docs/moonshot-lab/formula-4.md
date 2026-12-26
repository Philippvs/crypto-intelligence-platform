# Formula 4: only coins whose token profits

26 December 2026. Compares formula 3 with formula 4 for the 45 coins that were stored on that day.

## What was wrong

- Up to 35 points came from fees and revenue of the project, none from what token holders get.
- A collapse of the fees cost at most 5 points. STONK kept 62 points after a fall of about 88 %.
- Room to grow was measured by the market cap, so tokens that are still to come did not count.
- `VALIDATED` needed no minimum score, and one positive sign was enough for the watchlist. 34 of 45 coins were on it.

## What changed

- Income of token holders replaces revenue (8 points), and 0 limits the total to 50.
- A fall of the fees by more than half limits the total to 50. The last 7 days count too.
- Room to grow uses the value of all tokens.
- `VALIDATED` needs at least 60 points and a known income of token holders.
- The server refuses new coins that are clearly too weak.

## Result

Stored figures of that day, with fees and income loaded again from DefiLlama. 11 coins were validated before, 3 are now.

| Coin        | Formula 3 | Formula 4 | Before    | Now       | Reason                                                           |
| ----------- | --------: | --------: | --------- | --------- | ---------------------------------------------------------------- |
| aeon        |        62 |        65 | validated | validated | Income 7.5 % per year; little absolute usage (46,000 USD fees)   |
| Yield Basis |        72 |        63 | validated | validated | Income 9.3 %; only 43 % in circulation, last week clearly weaker |
| ORE         |        63 |        63 | validated | validated | Income above the value of all tokens; fees 27 % lower            |
| stake.link  |        65 |        59 | validated | watchlist | One point short; income 2.7 %, 38 % in circulation               |
| Ekubo       |        60 |        59 | watchlist | watchlist | No security check for Starknet                                   |
| Dolomite    |        66 |        54 | validated | watchlist | DefiLlama does not know what token holders get                   |
| BankrCoin   |        60 |        50 | watchlist | watchlist | Fees collapsed                                                   |
| STONK       |        62 |        50 | watchlist | watchlist | Fees collapsed                                                   |
| Sat Rush    |        50 |        50 | watchlist | watchlist | A few holders own more than 80 %                                 |
| Nullmask    |        57 |        48 | validated | watchlist | Fees collapsed, 0 for token holders                              |
| Kyber       |        54 |        46 | validated | watchlist | Fees down by more than half, 0 for token holders                 |
| Goldstein   |        47 |        45 | validated | watchlist | Low score                                                        |
| Tacit       |        45 |        43 | validated | watchlist | 0 for token holders                                              |
| Sport.fun   |        52 |        41 | validated | watchlist | Last week 71 % below the usual pace, 0 for token holders         |
| Renzo       |        39 |        39 | validated | watchlist | 0 for token holders                                              |
| AntSeed     |        33 |        28 | watchlist | watchlist | Hardly any measured usage                                        |

## What this does not show

- **No backtest.** The fixed formula is one day old. Old fees could be loaded, but not old holders, liquidity or scores, and the list holds only coins that still looked interesting. `moonshotScoreHistory` makes a real comparison possible after some months.
- **The weights and the limit of 60 points are assumptions.** They were not adjusted to move single coins, which is why stake.link misses by one point.
- **0 for token holders means that DefiLlama counts none.** It can miss buybacks.
- **Unlock dates** have no source. They belong into `mainRisk` or `thesis`.
