# GoPlus token security for Grok

**Why:** Nothing checks yet whether a token can be sold, taxed, frozen or minted, and holder figures are missing.

**Goal:** One read-only MCP tool, `check_token_security`, for one token by chain and contract address: critical findings, warnings, checks without a result, taxes, owner, creator share, holder count and top holders. Public API, no key.

**Non-goals:** Address, NFT, approval and phishing checks, automatic rejection of projects, storing data on its own, new pages.

## Approaches

1. **Translate GoPlus fields into findings with a meaning (picked):** in GoPlus "1" is sometimes good and sometimes bad, and formats differ per chain.
2. Pass on the raw answer: long and easy to misread.
3. A safety score of our own: suggests a certainty nobody has.

## Rules

- No finding never means safe. A fake JUP passed every contract check but had 2 holders. Fewer than 100 holders is therefore a warning.
- A check GoPlus did not answer is listed in `unknownChecks`, never counted as passed. For proxies GoPlus skips most checks.
- Chains: those of Moonshot Lab that GoPlus supports. Others get a clear error.
