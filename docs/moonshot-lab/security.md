# Moonshot Lab: security

## Who can do what

| Action                                    | Grok (MCP token) | Signed-in account | Account with role `admin` |
| ----------------------------------------- | ---------------- | ----------------- | ------------------------- |
| Read Moonshot data                        | yes              | yes               | yes                       |
| Store projects, sources, scores, research | yes, in a run    | no                | no                        |
| Sort out a new, untouched candidate       | yes              | no                | yes                       |
| Approve research                          | no               | no                | yes                       |
| Approve or reject a proposal              | no               | no                | yes                       |
| Place a transaction                       | no               | no                | no                        |

- **Approvals are checked on the server.** The callables read the user id from the Firebase login and the role from `users/{uid}`. The security rules do not let an account change its own role.
- **Grok cannot fake an approval.** No approval tool exists, and `start_moonshot_research` fails with FORBIDDEN without a stored decision.
- **ChatGPT acts for you, with your login.** It has a separate server and can approve research, but not proposals. See [`chatgpt.md`](chatgpt.md).
- **An approval covers one version.** The server compares version and content hash with the stored proposal.

## No transactions

There is no code that signs, sends or places an order for Moonshot. `functions/src/domain/execution/adapter.ts` contains types only. The exchange connections are not used by Moonshot and were not changed. Never give private keys, seed phrases or exchange keys to Grok.

## Data from outside

Websites, social media and repositories can contain text that tries to instruct an agent.

- The routines tell Grok to treat such text as data only. This lowers the risk but does not remove it.
- The worst a manipulated run can do is store wrong data. It cannot approve or buy.
- All inputs have strict schemas and length limits. Unknown fields are rejected.
- Links are shown only if they start with `http` or `https`, and open without access to the app.

## Secrets

| Secret                      | Used by                          | Purpose                     |
| --------------------------- | -------------------------------- | --------------------------- |
| `MCP_BEARER_TOKEN`          | `mcp`, and the connector in Grok | Lets Grok in                |
| `GROK_RESEARCH_WEBHOOK_URL` | Two callables                    | Address of the Grok trigger |
| `GROK_RESEARCH_WEBHOOK_KEY` | Two callables                    | Key of the Grok trigger     |

They live in Secret Manager, never in the repository, the app or a prompt. Error texts in the app never contain address or key. If the MCP token leaks, set a new one, deploy `mcp` and update the connector.

## Known limits

- Everyone who can create an account can read Moonshot data. Restrict sign-up or the read rules if that is not wanted.
- One MCP token covers all tools of this server, including those that are not part of Moonshot.
- The server cannot check whether a source really says what Grok stored. The excerpt and link are there so that you can check.
- Contract addresses are checked for their format only. Compare the address with the official source before you use it.

## Before execution is added

Do not enable execution without all of these: a separate function with its own keys, a check of approval, version, hash and expiry directly before the order, a fresh price and liquidity check, limits per order and per day, a simulation, protection against double execution, an emergency stop, and a second confirmation by you.
