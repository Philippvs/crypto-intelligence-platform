# Small caps and mid caps in Moonshot Lab

**Why:** The user wants a second search with less risk of a total loss, next to the one for small
coins. Both groups always stay apart, and the searches must not disturb each other.

**What the user decided:** a second routine with its own criteria, a switch in the view, a coin that
grows moves to the mid caps. The exact range was left to the builder.

## Range

100 million to 1 billion USD. On 26 December 2026 DefiLlama listed 17 projects in this range with
at least 100,000 USD fees in 30 days or 5 million USD deposits, but only 5 between 200 and 500
million. The range starts where small caps end, so no coin falls between both searches. Stricter
minimums, not the size, keep weak projects out.

## Rules

| Rule                     | Small caps        | Mid caps            |
| ------------------------ | ----------------- | ------------------- |
| New coins                | below 100 million | 100 million to 1 bn |
| Moves to the other group | from 120 million  | below 80 million    |
| Liquidity, or no score   | 50,000 USD        | 500,000 USD         |
| Usage: fees in 30 days   | 10,000 USD        | 100,000 USD         |
| or deposits              | 100,000 USD       | 5 million USD       |
| or users                 | 500               | 5,000               |

- The server decides the group. The space between 80 and 120 million keeps coins from jumping.
- A disputed or unknown market cap never moves a coin. A new mid cap needs a known one.
- Mark, note and research stay when a coin moves. A mid cap above 1 billion stays in the list.
- Each group has its own scale for the score, so scores of both groups cannot be compared. The
  score of small caps does not change.
- Each search gets and changes only coins, reports, rejections and open candidates of its group.
  Confirmed scams, copies and hidden coins count for both.
- Stored coins and reports without a group are small caps. The next refresh moves large ones.
- Tools without a group mean small caps, so the existing routine goes on without a change.

## App

Switch above the lists: Small caps, Mid caps. It is kept in the address. Lists, counts, last search
and data check belong to the chosen group.

## Approaches

1. **One collection with a field `segment` (chosen).** Mark, note and history survive a move, and a
   project cannot be listed twice.
2. Separate collections: no mixing by accident, but every move copies notes and history, and both
   have to be searched for duplicates.
3. Only a filter by market cap in the app: little work, but the searches would still share
   rejections and the score would not fit mid caps.

## Not included

Coins without a DEX pool, other groups, and handing candidates from one search to the other.
