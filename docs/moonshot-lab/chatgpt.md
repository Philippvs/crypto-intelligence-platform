# Moonshot Lab: ChatGPT as second opinion

ChatGPT reads what Grok stored, judges it, and passes on your decisions. It has its own MCP server; the one for Grok is unchanged.

|         | Grok               | ChatGPT                                          |
| ------- | ------------------ | ------------------------------------------------ |
| Address | function `mcp`     | `https://<project>.web.app/chatgpt/mcp`          |
| Sign-in | `MCP_BEARER_TOKEN` | OAuth with your app account, role `admin` needed |
| Can     | store research     | read, approve research, ask, reject, watchlist   |
| Cannot  | decide for you     | store research, decide on proposals, buy or sell |

## Tools

- Read: `get_research_overview`, `get_project`, `list_projects`, `list_discovery_runs`, `get_discovery_run`, `list_project_research`, `get_research_run`, `list_investment_proposals`
- Decide, in your name: `approve_research`, `request_further_research`, `reject_project`, `set_watchlist`

Decisions use the same functions as the buttons in the app and appear under Activity as "User through ChatGPT".

## Set up

The app shows these steps too: account menu → **Connect ChatGPT**.

1. Your account needs the role `admin`: field `role` with the text `admin` in the Firestore document `users/<your uid>`.
2. In ChatGPT on the web, open <https://chatgpt.com/plugins>, choose the plus button and **Add custom MCP server**.
3. Name: `Moonshot Lab`. Server URL: `https://cryptointelligenceplatform.web.app/chatgpt/mcp`. Authentication: OAuth. If you are asked how to register the client, choose the client metadata document (CIMD).
4. Create it and connect. The app opens: sign in and choose **Allow**.
5. Start a new chat and select Moonshot Lab with `@`.

OpenAI documents custom MCP servers for Business, Enterprise and Edu. Whether your Plus account offers them, and with write tools, shows only in step 2. Without them you decide in the app as before.

Example: _"@Moonshot Lab What do you think of today's research? Which projects are good candidates and why, and what is missing? Check the most important facts on the web. Do not approve anything yet."_ Then: _"Approve research for the first one."_

## How the sign-in works

The function `chatgpt` is a small OAuth 2.1 server for exactly one client, following [OpenAI's guide](https://developers.openai.com/apps-sdk/build/auth). Hosting forwards `/.well-known/oauth-*`, `/oauth/**` and `/chatgpt/**` to it.

- Only ChatGPT's published client id and redirect address are accepted. PKCE is required.
- A code works once, for 5 minutes. Access tokens last 1 hour, refresh tokens 30 days, and each refresh replaces them. Reuse of an old code or refresh token ends the connection.
- `chatgptGrants` holds only hashes and is closed to all clients.
- The role is checked on every request.
- **Moonshot Lab → AI agents → Disconnect ChatGPT** ends the access at once.

## Limits

- Research contains text from websites, which could try to talk ChatGPT into a decision. The server tells ChatGPT to ignore that, but it cannot prove who wanted a call. So read the confirmation in ChatGPT before you accept it. The worst case is a wrong research approval, rejection or watchlist change; proposals and money are out of reach.
- What ChatGPT reads is sent to OpenAI.
