# Moonshot Lab

Grok searches for coins every day and puts them into a list. You mark or hide them, and research them with ChatGPT, which keeps a note for each coin. Nothing is bought here.

```text
Grok routine ── bearer token ──▶ function `mcp` ─────┐
ChatGPT ── OAuth, role admin ──▶ function `chatgpt` ─┼─▶ domain/moonshot ──▶ Firestore ──▶ app
App ── sign-in, role admin ────▶ callables ──────────┤        │
Every 6 hours ─────────────────▶ schedule ───────────┘        └─ DEX Screener, GoPlus, DefiLlama
```

## Rules

- **The server loads all figures itself.** Agents send only research. A figure that cannot be loaded keeps its last value and date, and `figures.problems` says why.
- **Only coins with a DEX pool** can be listed. One project (same website or X account) is listed once.
- **A hidden coin stays away.** Grok cannot save it again, not under another address either.
- **The score** is the sum of five parts with 0 to 20 points each, given by Grok. A part without evidence adds nothing. It shows how interesting a coin is, not a chance of profit.
- **Notes are never lost.** Every version stays stored. Saving fails when somebody else changed the note in the meantime.
- **Grok does not see your notes** and cannot set marks.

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

| Collection         | Content                                                             |
| ------------------ | ------------------------------------------------------------------- |
| `moonshotCoins`    | One document per token: research, score, figures, mark, newest note |
| `moonshotNotes`    | Every version of every note                                         |
| `moonshotSearches` | Report and rejected candidates of each search                       |

Types: `functions/src/domain/moonshot/model.ts`. Clients read through the security rules; only the server writes.

## Tools

- Grok: `list_moonshot_coins`, `get_moonshot_coin`, `save_moonshot_coin`, `finish_moonshot_search`, plus the market tools in [phase2-market.md](../phase2-market.md). Prompt: [moonshot-discovery-routine.md](../grok/moonshot-discovery-routine.md).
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
