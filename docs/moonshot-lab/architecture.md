# Moonshot Lab: architecture

Grok finds and researches crypto projects. This app stores the results, checks them and asks you to decide. It cannot buy anything.

```text
Grok routine ── MCP + bearer token ──▶ Function `mcp` ──▶ domain/moonshot ──▶ Firestore
                                                              ▲                   │
App, signed-in admin ── callables ─────────────────────────────┘                   │
        ▲                    └── webhook (optional) ──▶ Grok research routine       │
        └───────────────────────── reads through security rules ───────────────────┘
```

## Parts

| Part               | Place                                             | Job                                             |
| ------------------ | ------------------------------------------------- | ----------------------------------------------- |
| Domain             | `functions/src/domain/moonshot/`                  | All rules: identity, scores, states, approvals  |
| MCP adapter        | `functions/src/mcp/moonshotTools.ts`              | Describes 32 tools and forwards to the domain   |
| Decisions          | `functions/src/moonshotCallables.ts`              | Approvals, rejections and watchlist of the user |
| Webhook            | `functions/src/domain/moonshot/dispatch.ts`       | Tells Grok that approved research is waiting    |
| Execution boundary | `functions/src/domain/execution/adapter.ts`       | Types only; there is no implementation          |
| App                | `src/pages/Moonshot*`, `src/components/moonshot/` | Eight pages under `/moonshot`                   |

The server never searches the web for Moonshot. The only exceptions are market figures: `search_dex_tokens` and `get_dex_token_market` read DEX Screener, `get_cmc_market` reads CoinMarketCap, `get_defi_protocol` reads DefiLlama, `check_token_security` reads GoPlus Security. They store nothing (see [phase2-market.md](../phase2-market.md)). Grok does the rest with its own tools and reports which sources it reached. The list of places to search is in `functions/src/domain/moonshot/catalog.ts`.

## Agents

The eight agents are roles that Grok takes on, not programs on this server. Discovery and Research have their own runs. Technology, On-Chain, Market and Investment work inside a research run. Monitoring works alone. Execution is disabled.

## Decisions made during the build

| Decision                                            | Reason                                                                                        |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| No MCP tools for approvals                          | The MCP token identifies Grok, not a person. Such a tool would let Grok approve its own work. |
| Role `admin` for decisions                          | Any account can sign in and read. The role can only be set in the Firebase console.           |
| The server calculates totals                        | Grok's totals would not be repeatable or comparable.                                          |
| Record ids are hashes of the content                | A repeated call finds the first record. No extra keys are needed.                             |
| One research order per approval, at most 3 attempts | A failed run may be repeated, but one approval must not become endless research.              |
| Webhook plus polling                                | The webhook may be missing or fail. The scheduled routine finds the order anyway.             |
| Runs end after 3 hours without a write              | A broken routine must not block the next one. The check runs on the next start or list call.  |
| UNSUITABLE goes back to review                      | Rejecting a project after research is your decision.                                          |
| Proposals cannot be edited                          | An approval names version and content hash, so it covers exactly what you saw.                |
| No status DRAFT                                     | Grok saves only finished proposals. SUPERSEDED and RESEARCH_REQUESTED were added instead.     |

## Extending it

- **Another discovery source:** add a line to `DISCOVERY_SOURCES`.
- **Another chain:** add it to `CHAIN_FAMILIES` in `chains.ts`.
- **Another agent system:** connect it to the same MCP server, or write another `ResearchDispatcher`.
- **Execution:** implement the types in `adapter.ts` as a separate function with its own approval check. See [security.md](security.md#before-execution-is-added).
