# Moonshot Lab

Grok searches for coins every day and puts them into a list. You mark or hide them, and research them with ChatGPT, which keeps a note for each coin. Nothing is bought here.

```text
Grok routine ── bearer token ──▶ function `mcp` ─────┐
ChatGPT ── OAuth, role admin ──▶ function `chatgpt` ─┼─▶ domain/moonshot ──▶ Firestore ──▶ app
App ── sign-in, role admin ────▶ callables ──────────┤        │
Every 6 hours ─────────────────▶ schedule ───────────┘        └─ DEX Screener, GoPlus, DefiLlama,
                                                               GeckoTerminal, GitHub, CoinMarketCap
```

## Rules

- **The server loads all figures itself.** Agents send only research. A figure that cannot be loaded keeps its last value and date, and `figures.problems` says why.
- **Wrong prices are filtered.** Pools whose price is more than twice or less than half of the usual one do not count. If DEX Screener and GeckoTerminal still differ that much, the market figures are not used.
- **All chains count together.** Grok names the same token on other chains. The server checks symbol and price before it adds liquidity and usage.
- **Contradictions are not used.** A market cap above the value of all tokens makes that value unknown. A figure that DefiLlama could not load keeps its last value.
- **Disputed market caps do not count.** If CoinMarketCap differs by more than a factor of 2, or another chain shows more than twice as much, the score uses no market cap. CoinMarketCap is asked once a day per coin, because its answers cost credits.
- **Usage under another address counts only with proof.** DefiLlama often knows one address of a token. If name and symbol fit but nobody named that address in `otherAddresses`, the usage counts only when DefiLlama and GeckoTerminal name the same CoinGecko id.
- **A creator with other bad tokens excludes nothing.** GoPlus reports it for honest tokens too, because many share a public deployment tool. It is shown as a warning.
- **Incomplete holder lists do not count.** If GoPlus knows fewer holders than GeckoTerminal saw traders in 24 hours, the score uses no holder figures.
- **Money in a bridge is no usage**, because it shows only that tokens are parked there.
- **Only coins with a DEX pool** can be listed. One project (same website or X account) is listed once.
- **A hidden coin stays away.** Grok cannot save it again, not under another address either.
- **The score is calculated**, see below. No agent can give points.
- **Notes are never lost.** Every version stays stored. Saving fails when somebody else changed the note in the meantime.
- **Grok does not see your notes** and cannot set marks.

## Small caps and mid caps

Each group has its own Grok routine and its own list in the app. The rules are in `functions/src/domain/moonshot/segments.ts`.

| Rule                                   | Small caps            | Mid caps                           |
| -------------------------------------- | --------------------- | ---------------------------------- |
| Market cap of new coins                | below 100 million USD | 100 million to below 1 billion USD |
| A listed coin moves to the other group | from 120 million USD  | below 80 million USD               |
| Liquidity, or the coin gets no score   | 50,000 USD            | 500,000 USD                        |
| Validated: fees in 30 days             | 10,000 USD            | 100,000 USD                        |
| or deposits                            | 100,000 USD           | 5 million USD                      |
| or users                               | 500                   | 5,000                              |

- **Every refresh checks the group.** A disputed or unknown market cap moves nothing. Mark, note and research stay when a coin moves.
- **The searches do not disturb each other.** Coins, reports, rejections and open candidates belong to one group. Only confirmed scams, copies and coins that you hid count for both.
- **Scores of both groups cannot be compared**, because each group has its own scale.
- Coins, reports and tool calls without a group are small caps.

## Watchlist and rejections

The server decides the stage in `functions/src/domain/moonshot/stage.ts`, with every new figure again. No agent can set it.

| Stage     | Meaning                                                                                                        |
| --------- | -------------------------------------------------------------------------------------------------------------- |
| Validated | None of the open points below. It means checked well enough, not a recommendation to buy                       |
| Watchlist | Real usage, but something is open. `openPoints` names it. Grok checks again after 7 days                       |
| Rejected  | Never stored as a coin, only in the report of the search, with a code, a proof, and chain and contract address |

| Open point            | Why the coin is not validated                                                                                                     |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `EXCLUDED`            | It gets no score, see below                                                                                                       |
| `PRICE_CONFLICT`      | DEX Screener and GeckoTerminal differ by more than a factor of 2                                                                  |
| `MARKET_CAP_CONFLICT` | The market cap is disputed, see above                                                                                             |
| `NO_PRODUCT_PROOF`    | No product page                                                                                                                   |
| `NO_USAGE_FIGURE`     | No fees, revenue, deposits or users known                                                                                         |
| `LITTLE_USAGE`        | Less usage than the group needs, see above                                                                                        |
| `TOO_NEW`             | DefiLlama shows fees on less than 30 days                                                                                         |
| `USAGE_COLLAPSED`     | Fees fell by more than half: the last 30 days, or the pace of the last 7 days, against an average month within the 90 days before |
| `CONCENTRATED`        | The largest holders own more than 80 %, without locked tokens, pools and labelled holders                                         |
| `HOLDER_CONFLICT`     | The list of holders is incomplete, see above                                                                                      |
| `NO_SECURITY_CHECK`   | GoPlus has no result                                                                                                              |
| `LITTLE_DATA`         | Less than 60 % of the points could be checked                                                                                     |
| `NO_HOLDER_INCOME`    | Users pay fees, but DefiLlama counts 0 for token holders                                                                          |
| `NO_HOLDER_FIGURE`    | Nobody knows whether token holders get a part                                                                                     |
| `LOW_SCORE`           | Less than 60 points                                                                                                               |

| Code              | Checked again after |
| ----------------- | ------------------- |
| `CONFIRMED_SCAM`  | never               |
| `COPY_OR_WRAPPED` | never               |
| `NOT_TRADABLE`    | 14 days             |
| `NO_PRODUCT`      | 30 days             |
| `TOO_LARGE`       | 30 days             |
| `TOO_SMALL`       | 30 days             |
| `USAGE_COLLAPSED` | 30 days             |
| `TOO_WEAK`        | 30 days             |

- **Only strong coins get in.** The server refuses a new coin with `EXCLUDED`, `NO_USAGE_FIGURE`, `LITTLE_USAGE`, `USAGE_COLLAPSED`, `CONCENTRATED` or `NO_HOLDER_INCOME`. A listed coin that gets weaker stays on the watchlist.
- **The app opens with the validated coins.** Watchlist and all coins are one click away.
- **A source that failed is no reason to reject.** Such a coin goes into `openCandidates`.
- **Search for growth:** `list_growing_protocols` goes through all projects on DefiLlama. It lists those with a token, at least 10,000 USD fees in 30 days, 25 % more than in the 30 days before, a last week that kept 70 % of that pace, and a market cap below 100 million USD or unknown. The routine for mid caps asks for another range. It only finds candidates; the rules above decide.
- **Candidates without a decision** are stored with the report (`openCandidates`). Grok gets them back for 14 days, until it saves or rejects them.
- Only the last 180 searches are read, so "never" lasts about three months with two searches per day.
- Rejections from before the watchlist name no address and block nothing.
- Coins from before the watchlist stay on it until Grok saves them with a product page.

## Score

`functions/src/domain/moonshot/score.ts` turns figures into 0 to 100 points. The same data always gives the same score.

**No score at all:** a critical security finding, less liquidity than the group needs, or more than 10 % tax on selling.

The limits for small caps:

| Part         | Points | Criterion                                                                                    | Points | No points at | All points at |
| ------------ | -----: | -------------------------------------------------------------------------------------------- | -----: | ------------ | ------------- |
| Usage        |     30 | Fees in 30 days                                                                              |     12 | 10,000 USD   | 1 million USD |
|              |        | Yearly income of token holders, compared with the value of all tokens                        |      8 | 1 %          | 20 %          |
|              |        | Money deposited                                                                              |      5 | 100,000 USD  | 50 million    |
|              |        | or active users in 30 days                                                                   |      5 | 500          | 50,000        |
|              |        | Fees in 30 days, or at the pace of the last 7 days if lower, against an average month before |      5 | -50 %        | +50 %         |
| Room to grow |     25 | Value of all tokens compared with yearly fees                                                |     15 | 100 times    | 5 times       |
|              |        | Value of all tokens                                                                          |     10 | 100 million  | 5 million     |
| Token owners |     20 | Largest holders, without locked tokens and pools                                             |     10 | 70 %         | 20 %          |
|              |        | Tokens already in circulation                                                                |      7 | 30 %         | 90 %          |
|              |        | Share of the creator                                                                         |      3 | 10 %         | 0 %           |
| Development  |     15 | Code changes in 90 days                                                                      |      6 | 1            | 100           |
|              |        | Developers, if the code still changes                                                        |      6 | 1            | 10            |
|              |        | Age of the latest release                                                                    |      3 | 365 days     | 60 days       |
| Trading      |     10 | Liquidity compared with market cap                                                           |      5 | 1 %          | 10 %          |
|              |        | Traders in 24 hours, busiest pool                                                            |      5 | 20           | 500           |

Mid caps have the same criteria and points, but these limits:

| Criterion                          | No points at  | All points at |
| ---------------------------------- | ------------- | ------------- |
| Fees in 30 days                    | 100,000 USD   | 10 million    |
| Money deposited                    | 5 million USD | 500 million   |
| or active users in 30 days         | 5,000         | 500,000       |
| Value of all tokens                | 1 billion     | 100 million   |
| Liquidity compared with market cap | 0.2 %         | 2 %           |
| Traders in 24 hours, busiest pool  | 100           | 2,000         |

- Between both limits the points rise evenly. Money and counts rise by factors: 100,000 USD fees lie halfway between 10,000 and 1 million. Percentages and days rise in equal steps.
- **At most 50 points**, however good the rest is, when the largest holders own more than 80 % (without locked tokens and known trading pools), when fees fell by more than half, or when users pay fees but DefiLlama counts 0 for token holders. `capReasons` names the reasons.
- **Income of token holders** is `holdersRevenue` of DefiLlama: payments and buybacks that happened. DefiLlama can miss some of them, so 0 means "none counted", not "none proven". Unknown costs the points, but sets no limit.
- **The value of all tokens** is the highest of three: the value from DEX Screener, price times largest supply, and the market cap. DEX Screener often counts only the tokens of today. Dates of unlocks have no source, so they are not part of the score.
- **Origin of the income:** fees for trading the project's own token do not count. No figure shows this, so Grok checks it and rejects such coins as `TOO_WEAK`.
- **Formula 5** changed only the value of all tokens, see [evaluation-2026-12.md](evaluation-2026-12.md).
- **What formula 4 changed** and how the coins moved: [formula-4.md](formula-4.md).
- **The fee trend** compares with the 90 days before the last 30. A younger project is measured by the days it has, but at least 30.
- **Tokens in circulation** are compared with the largest supply that can ever exist, if Grok found it in the documentation. This can only lower the points.
- **Missing data adds nothing.** `dataPercent` says how much of the 100 points could be checked, so a weak coin and an unknown one look different.
- **Half points** for figures that Grok found itself (each needs a source) and for code that is a fork or whose GitHub page does not name the website or X account of the coin.
- **Quick check:** the coin page rates every value as good, fair or weak. The limits in `src/components/moonshot/coinRating.ts` are round numbers near two thirds and one third of the points; a test fails when they no longer fit the scales. Next to them it shows the requirements for `VALIDATED`, as decided by the server.
- The weights are assumptions. `moonshotScoreHistory` keeps one score per coin and day with all values and the price, to check them after some months. After a change of the formula, increase `SCORE_FORMULA`; the next refresh calculates all coins again.
- The largest holders can include exchanges and staking contracts, because no source names them all. Grok can label them if a page names the address (`holderLabels`); the others still count, and `unexplainedHolders` lists them.
- GitHub is checked at most every 3 days per coin, because only about 8 checks per hour are possible without a key.

## Success check

`outcomes.ts` runs every day at 12:00 (Berlin) and shows whether the rules find better coins than those left out.

- **What is followed:** the first time that a coin becomes validated, gets on the watchlist, or is not listed (rejected as `CONFIRMED_SCAM`, `NO_PRODUCT`, `USAGE_COLLAPSED` or `TOO_WEAK`, or left open). Other codes are about size, copies or liquidity and are left out. A coin can appear once in each group.
- **Start:** the price of the first run after the decision, the same for all groups, and only with the liquidity that the group needs.
- **Result:** the price after 30 and 90 days, also compared with Bitcoin (WBTC). A token without any pool for 7 days is a total loss. A price that nobody could load within 7 days does not count.
- **In the app:** the median of each group. Below 20 coins the app says that they are too few to judge.
- **Limits:** a token that moved to a new address looks like a total loss. Payments to token holders are not part of the result.

## Finding wrong data

- **After every refresh** `dataCheck.ts` compares the figures and stores its result in `moonshotChecks/latest`. The list in the app shows it, and Grok gets the coins as `dataWarnings`. It reports fees that DefiLlama lists but the coin does not have, fees that differ by more than a factor of 2, scores that jump by 20 points or more (visible for 3 days), a source without new figures for half of the coins, and failed refreshes.
- **Real answers:** `functions/moonshot.recorded.test.js` rates 12 difficult coins from recorded answers of the sources. When a new kind of mistake appears, add the coin with `functions/scripts/record-sources.mjs`.
- **Memory:** `functions/memory.test.js` reads lists that are 20 % larger than those of DefiLlama and fails before a function would run out of memory. Update the sizes in it when the lists grow.

## Who can do what

|                        | Grok | ChatGPT, for you | Account with role `admin` | Other accounts |
| ---------------------- | ---- | ---------------- | ------------------------- | -------------- |
| Read coins             | yes  | yes              | yes                       | yes            |
| Read notes             | no   | yes              | yes                       | yes            |
| Add coins and research | yes  | no               | no                        | no             |
| Load current figures   | yes  | yes              | yes                       | no             |
| Write notes, set marks | no   | yes              | yes                       | no             |
| Buy or sell            | no   | no               | no                        | no             |

New accounts cannot be created in production, because sign-up is disabled in Firebase Auth.

## Data

| Collection             | Content                                                                    |
| ---------------------- | -------------------------------------------------------------------------- |
| `moonshotCoins`        | One document per token: research, facts, score, figures, mark, newest note |
| `moonshotNotes`        | Every version of every note                                                |
| `moonshotScoreHistory` | Score, values and price per coin and day; only the server reads it         |
| `moonshotChecks`       | `latest`: contradictions after the last refresh; `outcomes`: success check |
| `moonshotOutcomes`     | Start and later prices of each decision; only the server reads it          |
| `moonshotSearches`     | Report, rejected and open candidates of each search                        |

Types: `functions/src/domain/moonshot/model.ts`. Clients read through the security rules; only the server writes.

## Tools

- Grok: `list_moonshot_coins`, `get_moonshot_coin`, `save_moonshot_coin`, `finish_moonshot_search`, plus the market tools in [phase2-market.md](../phase2-market.md). Prompts: [small caps](../grok/moonshot-discovery-routine.md) and [mid caps](../grok/moonshot-mid-cap-routine.md).
- ChatGPT: `list_coins`, `get_coin`, `refresh_coin`, `save_note`, `mark_coin`.

## Connect ChatGPT

The app shows these steps too: account menu → **Connect ChatGPT**.

1. Your account needs the role `admin`: field `role` with the text `admin` in the Firestore document `users/<your uid>`.
2. In ChatGPT on the web, open <https://chatgpt.com/plugins>, choose the plus button and **Add custom MCP server**.
3. Name: `Moonshot Lab`. Server URL: `https://cryptointelligenceplatform.web.app/chatgpt/mcp`. Authentication: OAuth. If you are asked how to register the client, choose the client metadata document (CIMD).
4. Create it and connect. The app opens: sign in and choose **Allow**.
5. Start a new chat and select Moonshot Lab with `@`.

If ChatGPT was connected before the tools changed, refresh the tools in the settings of the plugin.

OpenAI documents custom MCP servers for Business, Enterprise and Edu. Whether another plan offers them, and with write tools, shows only in step 2.

### How the sign-in works

The function `chatgpt` is a small OAuth 2.1 server for exactly one client, following [OpenAI's guide](https://developers.openai.com/apps-sdk/build/auth). Hosting forwards `/.well-known/oauth-*`, `/oauth/**` and `/chatgpt/**` to it.

- Only ChatGPT's published client id and redirect address are accepted. PKCE is required.
- A code works once, for 5 minutes. Access tokens last 1 hour, refresh tokens 30 days, and each refresh replaces them. Reuse of an old code or refresh token ends the connection.
- `chatgptGrants` holds only hashes and is closed to all clients.
- The role is checked on every request.
- Account menu → **Connect ChatGPT → Disconnect ChatGPT** ends the access at once.

## Limits

- Research and notes contain text from websites, which could try to give an agent orders. The worst it can do is store wrong text or a wrong mark. Money is out of reach.
- Compare the contract address with the official site before you buy anywhere.
- What ChatGPT reads is sent to OpenAI.

## Tests

| Command               | Checks                                                        |
| --------------------- | ------------------------------------------------------------- |
| `pnpm test:functions` | Rules, all tools through the MCP protocol, sign-in of ChatGPT |
| `pnpm test:emulator`  | Real Firestore: transactions and security rules               |
| `pnpm test`           | Sorting, filters and rendering in the app                     |
| `pnpm test:e2e`       | The app in the browser                                        |
