# React Firebase Template

GitHub template for new Vite + React + TypeScript + Firebase apps, with the same local emulator DX and agent rules used across your projects.

## Stack

- React 19 + Vite + TypeScript (strict)
- Material UI
- TanStack Router + TanStack Query
- Firebase (Auth, Firestore, Storage, Functions) + Emulator Suite
- Valibot for boundary validation
- `pnpm`, ESLint, Prettier, Vitest, Playwright

## Use as a GitHub template

1. Push this repo to GitHub.
2. Settings → **Template repository**.
3. Create new repos with **Use this template**.

Then replace `demo-react-firebase-template` in `.firebaserc`, `scripts/emulator-ports.mjs`, and `src/data/emulatorPorts.ts`, and fill `.env` from `.env.example`.

## Prerequisites

- Node 22+
- `pnpm`
- Java 21+ (Firestore emulator)

## Setup

```bash
pnpm install
npm --prefix functions ci
cp .env.example .env
```

## Daily development

```bash
pnpm dev:local
```

Starts emulators, seeds a demo user, and Vite:

| URL         | Port                  |
| ----------- | --------------------- |
| App         | http://127.0.0.1:3100 |
| Emulator UI | http://127.0.0.1:4100 |

Demo login (after seed): `demo@example.com` / `password123` (emulators only; production uses Google sign-in)

`pnpm seed` also **wipes** all paper-trading collections in the emulator, then seeds a small Paper ledger (open BTC limit, filled ETH position + fill, Paper exchange) for local UI/e2e.

Ports are non-default so this stack can run next to other Firebase projects. Free them with:

```bash
pnpm free:ports
```

Vite only (no emulators): `pnpm dev`

## Scripts

| Script                               | Purpose                                        |
| ------------------------------------ | ---------------------------------------------- |
| `pnpm dev:local`                     | Emulators + seed + Vite                        |
| `pnpm free:ports`                    | Kill listeners on template ports               |
| `pnpm emulators`                     | Emulators only                                 |
| `pnpm seed`                          | Seed running emulators                         |
| `pnpm seed:moonshot`                 | Replace local Moonshot data with demo projects |
| `pnpm typecheck` / `lint` / `format` | Quality                                        |
| `pnpm test`                          | Vitest (architecture, schemas, port sync)      |
| `pnpm test:functions`                | Functions and MCP tests                        |
| `pnpm test:emulator`                 | Moonshot Lab against the Firestore emulator    |
| `pnpm docs:moonshot`                 | Regenerate the Moonshot tool reference         |
| `pnpm test:e2e`                      | Playwright against emulators + Vite            |
| `pnpm test:e2e:install`              | Install Chromium for Playwright                |
| `pnpm verify`                        | Unit/build gate                                |
| `pnpm verify:e2e`                    | `verify` + emulator tests + Playwright         |
| `pnpm build` / `deploy`              | Hosting build / deploy                         |

## GitHub Actions Secrets

`main` deploys Hosting from GitHub Actions only when these repository secrets are set:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `FIREBASE_TOKEN`

PR / CI builds fall back to demo Firebase values so validation can still run without production secrets. The deploy job on `main` does **not** fall back: it fails fast if any production secret is missing.

### Playwright

```bash
pnpm test:e2e:install   # once
pnpm test:e2e           # starts emulators, seeds demo user, runs smoke journeys
```

Specs live in `e2e/`. The webServer entry is `scripts/start-e2e.mjs` (same ports as `dev:local`, no Emulator UI).

## Architecture

Layers (enforced by `src/architecture.test.ts` + ESLint):

`routes` → `pages` → `components` → `hooks` → `data` → `firebase.ts`

Routing APIs stay in `src/routes/`. See `AGENTS.md` and `.cursor/rules/`.

## Agent skills

Project skills live under `.agents/skills/`:

- Firebase basics / auth / Firestore / hosting / rules auditor
- Frontend design

## MCP (Phase 0–1)

HTTPS Function `mcp` (`europe-west8`), Streamable HTTP, Bearer auth (`MCP_BEARER_TOKEN`).

- Phase 0 connector setup: [`docs/mcp-poc.md`](docs/mcp-poc.md)
- Phase 1 tools (YouTube + analyses): [`docs/phase1-mcp.md`](docs/phase1-mcp.md)
- Phase 2 market data: [`docs/phase2-market.md`](docs/phase2-market.md)
- Phase 3 Tenor dashboard: [`docs/phase3-dashboard.md`](docs/phase3-dashboard.md)

## Moonshot Lab

Grok finds and researches crypto projects through MCP; you decide at `/moonshot`. Nothing is ever bought.

- Overview: [`architecture.md`](docs/moonshot-lab/architecture.md), [`workflows.md`](docs/moonshot-lab/workflows.md) (includes setup and first test)
- Reference: [`mcp-tools.md`](docs/moonshot-lab/mcp-tools.md), [`data-model.md`](docs/moonshot-lab/data-model.md), [`security.md`](docs/moonshot-lab/security.md)
- ChatGPT as second opinion: [`chatgpt.md`](docs/moonshot-lab/chatgpt.md)
- Grok routines: [`discovery`](docs/grok/moonshot-discovery-routine.md), [`research`](docs/grok/moonshot-research-agent.md)

`pnpm dev:local` fills the local emulator with nine invented projects in different states. They never reach a real Firebase project.

Decisions need `role: 'admin'` in `users/{uid}`. The seeded demo user has it.

## New Firebase project checklist

1. Create a Firebase project; enable Auth (Google; create your account, then turn off **Authentication → Settings → User actions → Enable create**, because every signed-in user can read the shared data), Firestore, Storage, Functions.
2. Update `.firebaserc` and env vars.
3. Deploy rules: `firebase deploy --only firestore:rules,storage`
4. Deploy functions and hosting when ready.
