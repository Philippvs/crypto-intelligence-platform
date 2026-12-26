# GitHub in the MCP server

**Why:** the other sources show price, security and usage, but not whether somebody is building the
product. GitHub helps to score product and team.

**Tool:** `get_github_activity` (read-only) takes an account or repository link and returns
activity of the last 90 days, people, releases, origin and age.

**Decisions**

- It works with or without a key. Firebase only deploys when the secret `GITHUB_TOKEN` exists, so it
  holds `none` while there is no key.
- An expired key does not stop the search: calls go on without it, and the answer says `rejected`.
- One call of the tool needs 5 to 7 calls to GitHub, so about 8 per hour are possible without a key.
- Bots are not counted as people. Mail addresses in commits are never returned.
- Missing data is `null`. Private code is no reason for fewer points.

**Not chosen:** a score for the code (stars and commits can be faked) and stored results.
