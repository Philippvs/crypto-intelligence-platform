# Evaluation of the search, December 2026

Three ideas were tested before anything was built. The rule was set in advance: a new search is better only if the median of its finds after 90 days beats the old search and all comparable projects.

## Data

412 projects with fees and a token on DefiLlama, at 10 dates of the last year, small caps below 100 million USD. "Top 8" are the first eight entries of each list.

| Selection              | Median after 90 days | Lost more than half | More than doubled |
| ---------------------- | -------------------: | ------------------: | ----------------: |
| All comparable         |                -23 % |                22 % |               4 % |
| Growing fees, all      |                -25 % |                25 % |               3 % |
| Income of holders, all |                -25 % |                22 % |               3 % |
| Growing fees, top 8    |                -34 % |                33 % |               8 % |
| Income of holders, top |                -44 % |                45 % |               9 % |

## Decisions

- **No search by income of token holders compared with market cap.** It did not pass the test. High income at a low price was rather a warning.
- **The value of all tokens uses the highest known value** (formula 5). DEX Screener often counts only the tokens of today. ORE falls from 63 to 55 points, Sat Rush from 50 to 38, Tacit from 43 to 34, Yield Basis from 63 to 61, EVAA from 18 to 16; 40 of 45 coins stay the same.
- **Fees for trading the project's own token are no real income.** No figure shows this, so the prompts ask Grok to check it.
- **Every decision is followed**, see "Success check" in the [README](README.md).

## Limits

- Old market caps were estimated with the supply of today.
- The top 8 by income come from only 29 projects, so chance plays a part.
- Tested was the search, not the check by Grok and not the score. **Nothing shows yet that Moonshot Lab finds better coins than chance.**
