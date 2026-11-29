# Phase 0: MCP Proof of Concept

Minimal Crypto Intelligence MCP server hosted as a Firebase HTTPS Function.

## What it is

| Item      | Value                                       |
| --------- | ------------------------------------------- |
| Function  | `mcp`                                       |
| Region    | `europe-west8`                              |
| Transport | Stateless Streamable HTTP (JSON responses)  |
| Tool      | `get_app_info`                              |
| Auth      | `Authorization: Bearer <token>`             |
| Secret    | Firebase Secret Manager: `MCP_BEARER_TOKEN` |

This is **not** the Firebase Marketplace / Firebase MCP plugin. That plugin manages Firebase projects. This endpoint exposes application tools for Grok Bot.

## Local secret (emulator)

Create `functions/.secret.local` (gitignored via `*.local`):

```bash
MCP_BEARER_TOKEN=replace-with-a-long-random-secret
```

Never commit this file. Never put the token in chat logs or source.

## Deploy secret + function

```bash
# Set the secret once (prompted; value is not stored in git)
firebase functions:secrets:set MCP_BEARER_TOKEN --project <your-firebase-project-id>

# Build and deploy the HTTPS function
npm --prefix functions run build
firebase deploy --only functions:mcp --project <your-firebase-project-id>
```

Production project: `cryptointelligenceplatform` (`.firebaserc` default). Local emulators keep the `demo` alias.

**Live MCP URL (verified):**

```text
https://europe-west8-cryptointelligenceplatform.cloudfunctions.net/mcp
```

Cloud Run URI (equivalent): `https://mcp-2gezgoun4a-oc.a.run.app`

Bearer token: Firebase Secret `MCP_BEARER_TOKEN` (also mirrored locally in gitignored `functions/.secret.local`).

## Curl smoke test (before Grok Bot)

```bash
export MCP_URL='https://europe-west8-<your-firebase-project-id>.cloudfunctions.net/mcp'
export MCP_TOKEN='…'   # same value as MCP_BEARER_TOKEN; do not commit

# initialize
curl -sS -X POST "$MCP_URL" \
  -H "Authorization: Bearer $MCP_TOKEN" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"curl","version":"0.0.0"}}}'

# tools/list
curl -sS -X POST "$MCP_URL" \
  -H "Authorization: Bearer $MCP_TOKEN" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'

# tools/call get_app_info
curl -sS -X POST "$MCP_URL" \
  -H "Authorization: Bearer $MCP_TOKEN" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_app_info","arguments":{}}}'
```

Missing or wrong Bearer → HTTP `401`. The response body must not contain the secret.

## Grok Bot 1.2.3 connector setup (macOS)

1. Deploy `mcp` and confirm curl works over **public HTTPS** (Grok Bot cannot reach `localhost` / the Functions emulator without a tunnel).
2. Open **Grok Bot** → **Connect apps**.
3. Choose **Add a custom connector** (bottom of the list).
4. Configure:

| Field             | Value                                                                    |
| ----------------- | ------------------------------------------------------------------------ |
| Name              | `Crypto Intelligence` (or similar)                                       |
| Type              | **Remote HTTPS**                                                         |
| Server URL        | `https://europe-west8-cryptointelligenceplatform.cloudfunctions.net/mcp` |
| HTTP header name  | `Authorization`                                                          |
| HTTP header value | `Bearer <MCP_BEARER_TOKEN from functions/.secret.local>`                 |

5. Save / **Add plugin**.
6. In chat, attach `@Crypto Intelligence` (or your chosen name).
7. Ask: `Call get_app_info and show the result.`
8. On the connector page, set `get_app_info` to **Always allow** or **Needs approval** as you prefer (Grok Bot 1.2.3 tool permissions).

Do **not** paste the bearer token into ordinary chat. Prefer the connector header field or Grok Bot’s secure secret UI if the Bot asks for credentials.

## Mobile

Connectors are **account-wide**. After adding on macOS, open Grok Bot on mobile → Connect apps and confirm `Crypto Intelligence` appears. Attach it in a chat and invoke `get_app_info`. If mobile cannot _add_ custom connectors, desktop-add + mobile-use still satisfies the PoC.

## Acceptance checklist

- [ ] `initialize` works over public HTTPS
- [ ] `tools/list` returns `get_app_info`
- [ ] `get_app_info` invokes successfully (curl and Grok Bot)
- [ ] Missing/invalid Bearer → `401`
- [ ] Remote HTTPS custom connector saved in Grok Bot 1.2.3 on macOS
- [ ] Grok Bot returns `get_app_info` result in chat
- [ ] Connector usable from mobile Grok Bot (if account-wide connectors are available)

## Automated tests

```bash
npm --prefix functions test
```

Covers bearer auth, in-memory MCP initialize / tools/list / tools/call, and HTTP 401 vs success paths.

## Out of scope (stop here)

No YouTube, Firestore domain collections, analysis schema, or SPA changes until Phase 0 is personally verified in Grok Bot.
