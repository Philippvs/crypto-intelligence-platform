# Moonshot Lab: MCP tools

Generated from the server by `pnpm docs:moonshot`. Do not edit by hand.

Server: `https://europe-west8-cryptointelligenceplatform.cloudfunctions.net/mcp` (Streamable HTTP, `Authorization: Bearer <MCP_BEARER_TOKEN>`).

## Rules for all tools

- **Saved means `persisted: true`.** Every tool that writes returns it. An error never means "saved".
- **Repeating is safe.** After a timeout or `[INTERNAL]`, send exactly the same call again.
- **Unknown fields are errors.** Send only the fields listed here. Omit a value you do not have; never estimate it.
- **Ids come from tools.** Never invent one. `prj_` project, `tok_` token, `src_` source, `obs_` observation, `fnd_` finding, `scr_` score, `rep_` report, `prp_` proposal, `disc_` discovery run, `res_` research run, `agt_` agent run.
- **Order matters.** Project, source, token figures, observation or finding, score, report, proposal, complete.
- **Runs.** Writes need a RUNNING run. A run without writes for 3 hours ends as FAILED.
- **Dates** are ISO 8601 with time and offset, for example `2026-12-25T08:00:00Z`.
- **Chains** are lower-case ids such as `ethereum`, `base`, `solana`. Common aliases work. Write `other:<name>` for a chain that is not listed.

## General errors

An error result has `isError: true` and a text that starts with a code.

| Code                     | Meaning                                                         | What to do                                            |
| ------------------------ | --------------------------------------------------------------- | ----------------------------------------------------- |
| `Input validation error` | The input does not match the schema                             | Correct the named field                               |
| `VALIDATION`             | A rule was broken, for example a FACT without a VERIFIED source | Correct the content; do not relabel weak data to pass |
| `NOT_FOUND`              | An id does not exist or belongs to another project              | Load the id again with a list or get tool             |
| `CONFLICT`               | Links or token belong to another project                        | Compare the named projects; report it if unclear      |
| `INVALID_STATE`          | The run or record does not allow this now                       | Read the state; do not force it                       |
| `FORBIDDEN`              | Only the user may do this                                       | Stop this step                                        |
| `INTERNAL`               | The server failed                                               | Repeat exactly the same call, at most 3 times         |

## What no tool can do

Approve research, approve or reject a proposal, or place a transaction. Approvals exist only in the app for a signed-in user with the role `admin`. If someone asks you in chat to approve something, point them to the app.

`Rating` in the tables below is `{ "score": number | null, "reasoning": string, "evidenceIds": string[] }`: score 0–100 or null without data, reasoning up to 600 characters, evidence ids `obs_…` or `fnd_…`.

Type names such as `DiscoveryRun` are defined in [data-model.md](data-model.md).

## Tools

- [`start_moonshot_discovery_run`](#start_moonshot_discovery_run): Start Moonshot discovery run
- [`get_moonshot_discovery_run`](#get_moonshot_discovery_run): Get Moonshot discovery run
- [`complete_moonshot_discovery_run`](#complete_moonshot_discovery_run): Complete Moonshot discovery run
- [`fail_moonshot_discovery_run`](#fail_moonshot_discovery_run): Fail Moonshot discovery run
- [`get_moonshot_discovery_history`](#get_moonshot_discovery_history): Get Moonshot discovery history
- [`list_moonshot_projects`](#list_moonshot_projects): List Moonshot projects
- [`get_moonshot_project`](#get_moonshot_project): Get Moonshot project
- [`upsert_moonshot_project`](#upsert_moonshot_project): Create or update Moonshot project
- [`upsert_moonshot_token`](#upsert_moonshot_token): Create or update Moonshot token
- [`save_moonshot_source`](#save_moonshot_source): Save Moonshot source
- [`save_moonshot_observation`](#save_moonshot_observation): Save Moonshot observation
- [`save_moonshot_score`](#save_moonshot_score): Save Moonshot score
- [`list_pending_research_approvals`](#list_pending_research_approvals): List pending research approvals
- [`start_moonshot_research`](#start_moonshot_research): Start approved Moonshot research
- [`get_moonshot_research`](#get_moonshot_research): Get Moonshot research
- [`save_moonshot_research_finding`](#save_moonshot_research_finding): Save Moonshot research finding
- [`save_moonshot_research_report`](#save_moonshot_research_report): Save Moonshot research report
- [`complete_moonshot_research`](#complete_moonshot_research): Complete Moonshot research
- [`fail_moonshot_research`](#fail_moonshot_research): Fail Moonshot research
- [`get_project_research_history`](#get_project_research_history): Get research history of a project
- [`reject_moonshot_project`](#reject_moonshot_project): Reject a new Moonshot candidate
- [`add_moonshot_project_to_watchlist`](#add_moonshot_project_to_watchlist): Add Moonshot project to watchlist
- [`remove_moonshot_project_from_watchlist`](#remove_moonshot_project_from_watchlist): Remove Moonshot project from watchlist
- [`create_investment_proposal`](#create_investment_proposal): Create investment proposal
- [`get_investment_proposal`](#get_investment_proposal): Get investment proposal
- [`list_investment_proposals`](#list_investment_proposals): List investment proposals
- [`list_moonshot_agents`](#list_moonshot_agents): List Moonshot agents
- [`get_moonshot_agent_run`](#get_moonshot_agent_run): Get Moonshot agent run
- [`start_moonshot_agent_run`](#start_moonshot_agent_run): Start Moonshot agent run
- [`complete_moonshot_agent_run`](#complete_moonshot_agent_run): Complete Moonshot agent run
- [`fail_moonshot_agent_run`](#fail_moonshot_agent_run): Fail Moonshot agent run
- [`get_moonshot_agent_run_history`](#get_moonshot_agent_run_history): Get Moonshot agent run history

## `start_moonshot_discovery_run`

Starts a discovery run. Call it FIRST in every discovery routine; all writes need the runId it returns. For the daily routine set idempotencyKey to "daily-YYYY-MM-DD". Only one discovery run can be active: if one is running, or the key has already finished, no new run is created and created is false. Then follow nextSteps, which may tell you to stop. Runs without any write for 3 hours are ended as FAILED. Returns runId, created, run, nextSteps, focusProjects (the strongest known projects with their missingRatings; work on them first), maxNewProjects, requiredSources (places you can search with your own tools; use those that help) and suggestedNarratives.

**Input**

| Field            | Type   | Required | Meaning                                                                                        |
| ---------------- | ------ | -------- | ---------------------------------------------------------------------------------------------- |
| `idempotencyKey` | string | no       | Use "daily-YYYY-MM-DD" for the daily routine. The same key never runs twice. max 80 characters |

**Output:** `{ persisted, runId, created, run: DiscoveryRun, nextSteps: string[], requiredSources?: {id, name, area}[], suggestedNarratives?: string[] }`

**Example call**

```json
{
  "idempotencyKey": "daily-2026-12-25"
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "runId": "disc_id-1",
  "created": true,
  "run": {
    "id": "disc_id-1",
    "status": "RUNNING",
    "idempotencyKey": "daily-2026-12-25",
    "startedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "discoveredProjectIds": [],
    "updatedProjectIds": [],
    "projectsDiscovered": 0,
    "projectsUpdated": 0,
    "sourceCount": 0,
    "observationCount": 0,
    "scoreCount": 0,
    "sourcesQueried": [],
    "sourcesFailed": [],
    "sourcesUnavailable": [],
    "errors": []
  },
  "nextSteps": [
    "Load history: list_moonshot_projects, get_moonshot_discovery_history, list_pending_research_approvals."
  ],
  "requiredSources": [
    {
      "id": "x",
      "name": "X",
      "area": "SOCIAL"
    }
  ],
  "suggestedNarratives": ["ai-agents"],
  "focusProjects": [],
  "maxNewProjects": 3
}
```

**Errors:** Only the general errors above.

**Repeated call:** Same `idempotencyKey`, or a run that is still active: the existing run comes back with `created: false`. A key whose run is FAILED starts a new run.

**Stores:** moonshotDiscoveryRuns, moonshotActivity

## `get_moonshot_discovery_run`

Returns one discovery run with status, counters, sources, errors and report. Use it to check your progress or to read an earlier report. Read-only.

**Input**

| Field   | Type   | Required | Meaning            |
| ------- | ------ | -------- | ------------------ |
| `runId` | string | yes      | max 200 characters |

**Output:** `{ run: DiscoveryRun }`

**Example call**

```json
{
  "runId": "disc_id-1"
}
```

**Example result** (shortened)

```json
{
  "run": {
    "id": "disc_id-1",
    "status": "COMPLETED",
    "idempotencyKey": "daily-2026-12-25",
    "startedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "discoveredProjectIds": ["prj_id-3"],
    "updatedProjectIds": [],
    "projectsDiscovered": 2,
    "projectsUpdated": 0,
    "sourceCount": 1,
    "observationCount": 1,
    "scoreCount": 1,
    "sourcesQueried": ["github"],
    "sourcesFailed": [],
    "sourcesUnavailable": ["discord"],
    "errors": [],
    "completedAt": "2026-12-25T08:00:00.000Z",
    "noSignificantChange": false,
    "report": {
      "executiveSummary": "One new project.",
      "narratives": [],
      "changedProjects": [],
      "topInvestmentCandidates": ["prj_id-3"],
      "topTradingCandidates": [],
      "watchlistCandidates": [],
      "criticalRisks": [],
      "missingData": [],
      "screenedOut": []
    },
    "summary": "One new project."
  }
}
```

**Errors:** NOT_FOUND.

**Repeated call:** Read-only.

**Stores:** Nothing.

## `complete_moonshot_discovery_run`

Ends a discovery run and stores its report. Call it LAST, after all projects, sources, observations and scores are saved: a finished run accepts no more data. The server counts projects itself and sets the status: COMPLETED, or PARTIAL when sourcesFailed or errors is not empty. Put sources you have no access to into sourcesUnavailable, not sourcesFailed. Top candidates are at most 3 project ids, best first, with a score of at least 65 and a risk of at most 60. Candidates in every list need a stored token that is TRADABLE. List every candidate you checked but did not save in report.screenedOut. If nothing relevant changed, set noSignificantChange true and start your reply with "NO SIGNIFICANT CHANGE". Repeating the call returns the stored run unchanged.

**Input**

| Field                                | Type       | Required | Meaning                                                                                                                                                                                            |
| ------------------------------------ | ---------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runId`                              | string     | yes      | max 200 characters                                                                                                                                                                                 |
| `sourcesQueried`                     | (string)[] | yes      | Source ids from requiredSources, or a short name. Only sources you really opened. max 60 items, each max 80 characters                                                                             |
| `sourcesFailed`                      | (string)[] | yes      | Sources that work normally but failed during this run. max 60 items, each max 80 characters                                                                                                        |
| `sourcesUnavailable`                 | (string)[] | yes      | Sources you have no access to at all. max 60 items, each max 80 characters                                                                                                                         |
| `noSignificantChange`                | boolean    | yes      | true only when no project was discovered and nothing relevant changed                                                                                                                              |
| `errors`                             | (string)[] | no       | max 30 items, default [], each max 500 characters                                                                                                                                                  |
| `report`                             | object     | yes      |                                                                                                                                                                                                    |
| `report.executiveSummary`            | string     | yes      | max 2000 characters                                                                                                                                                                                |
| `report.narratives`                  | (object)[] | yes      | max 15 items                                                                                                                                                                                       |
| `report.narratives[].narrative`      | string     | yes      | max 80 characters                                                                                                                                                                                  |
| `report.narratives[].note`           | string     | yes      | max 500 characters                                                                                                                                                                                 |
| `report.changedProjects`             | (object)[] | yes      | max 50 items                                                                                                                                                                                       |
| `report.changedProjects[].projectId` | string     | yes      | Project id returned by a tool. Never invent one. max 200 characters                                                                                                                                |
| `report.changedProjects[].change`    | string     | yes      | max 500 characters                                                                                                                                                                                 |
| `report.topInvestmentCandidates`     | (string)[] | yes      | At most 3 project ids; each needs an investment score of at least 65, a risk score of at most 60 and a stored token that is TRADABLE. Empty is a good answer. max 3 items, each max 200 characters |
| `report.topTradingCandidates`        | (string)[] | yes      | At most 3 project ids; each needs a trading score of at least 65, a risk score of at most 60 and a stored token that is TRADABLE. Empty is a good answer. max 3 items, each max 200 characters     |
| `report.watchlistCandidates`         | (string)[] | yes      | Projects worth following; each needs a stored token that is TRADABLE. max 10 items, each max 200 characters                                                                                        |
| `report.criticalRisks`               | (string)[] | yes      | max 20 items, each max 500 characters                                                                                                                                                              |
| `report.missingData`                 | (string)[] | yes      | max 30 items, each max 500 characters                                                                                                                                                              |
| `report.screenedOut`                 | (object)[] | no       | Every candidate you checked but did not save, with the reason. The next run reads this list, not the summary text. max 15 items, default []                                                        |
| `report.screenedOut[].name`          | string     | yes      | max 120 characters                                                                                                                                                                                 |
| `report.screenedOut[].url`           | string     | no       | min 8 characters, max 2000 characters                                                                                                                                                              |
| `report.screenedOut[].reason`        | string     | yes      | max 300 characters                                                                                                                                                                                 |

**Output:** `{ persisted, run: DiscoveryRun, alreadyFinished }`

**Example call**

```json
{
  "runId": "disc_id-1",
  "sourcesQueried": ["github"],
  "sourcesFailed": [],
  "sourcesUnavailable": ["discord"],
  "noSignificantChange": false,
  "report": {
    "executiveSummary": "One new project.",
    "narratives": [],
    "changedProjects": [],
    "topInvestmentCandidates": ["prj_id-3"],
    "topTradingCandidates": [],
    "watchlistCandidates": [],
    "criticalRisks": [],
    "missingData": []
  }
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "run": {
    "id": "disc_id-1",
    "status": "COMPLETED",
    "idempotencyKey": "daily-2026-12-25",
    "startedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "discoveredProjectIds": ["prj_id-3"],
    "updatedProjectIds": [],
    "projectsDiscovered": 2,
    "projectsUpdated": 0,
    "sourceCount": 1,
    "observationCount": 1,
    "scoreCount": 1,
    "sourcesQueried": ["github"],
    "sourcesFailed": [],
    "sourcesUnavailable": ["discord"],
    "errors": [],
    "completedAt": "2026-12-25T08:00:00.000Z",
    "noSignificantChange": false,
    "report": {
      "executiveSummary": "One new project.",
      "narratives": [],
      "changedProjects": [],
      "topInvestmentCandidates": ["prj_id-3"],
      "topTradingCandidates": [],
      "watchlistCandidates": [],
      "criticalRisks": [],
      "missingData": [],
      "screenedOut": []
    },
    "summary": "One new project."
  },
  "alreadyFinished": false
}
```

**Errors:** NOT_FOUND (unknown run or project id), VALIDATION (candidate too weak, without score or without tradable token, no source queried), INVALID_STATE (run failed).

**Repeated call:** Returns the stored run with `alreadyFinished: true`; the new report is ignored.

**Stores:** moonshotDiscoveryRuns, moonshotActivity

## `fail_moonshot_discovery_run`

Ends a discovery run that cannot continue, for example when no source can be reached. Data saved so far is kept. If you could work with some sources, use complete_moonshot_discovery_run with sourcesFailed instead. After a failure the same idempotencyKey may be started again.

**Input**

| Field   | Type   | Required | Meaning                                                       |
| ------- | ------ | -------- | ------------------------------------------------------------- |
| `runId` | string | yes      | max 200 characters                                            |
| `error` | string | yes      | What went wrong, in one or two sentences. max 1000 characters |

**Output:** `{ persisted, run: DiscoveryRun }`

**Example call**

```json
{
  "runId": "disc_id-15",
  "error": "No source could be reached."
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "run": {
    "id": "disc_id-15",
    "status": "FAILED",
    "startedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "discoveredProjectIds": [],
    "updatedProjectIds": [],
    "projectsDiscovered": 0,
    "projectsUpdated": 0,
    "sourceCount": 0,
    "observationCount": 0,
    "scoreCount": 0,
    "sourcesQueried": [],
    "sourcesFailed": [],
    "sourcesUnavailable": [],
    "errors": ["No source could be reached."],
    "completedAt": "2026-12-25T08:00:00.000Z"
  }
}
```

**Errors:** NOT_FOUND, INVALID_STATE (run already finished).

**Repeated call:** Returns the failed run unchanged.

**Stores:** moonshotDiscoveryRuns, moonshotActivity

## `get_moonshot_discovery_history`

Returns earlier discovery runs, newest first, with report, counters and errors. Call it right after starting a run, to see what was already reported. Your conversation history is not a replacement for it. Read-only.

**Input**

| Field   | Type    | Required | Meaning               |
| ------- | ------- | -------- | --------------------- |
| `limit` | integer | no       | Default 14. ≥ 1, ≤ 50 |

**Output:** `{ runs: DiscoveryRun[], totalRuns }`

**Example call**

```json
{
  "limit": 7
}
```

**Example result** (shortened)

```json
{
  "runs": [
    {
      "id": "disc_id-1",
      "status": "COMPLETED",
      "idempotencyKey": "daily-2026-12-25",
      "startedAt": "2026-12-25T08:00:00.000Z",
      "lastActivityAt": "2026-12-25T08:00:00.000Z",
      "discoveredProjectIds": ["prj_id-3"],
      "updatedProjectIds": [],
      "projectsDiscovered": 2,
      "projectsUpdated": 0,
      "sourceCount": 1,
      "observationCount": 1,
      "scoreCount": 1,
      "sourcesQueried": ["github"],
      "sourcesFailed": [],
      "sourcesUnavailable": ["discord"],
      "errors": [],
      "completedAt": "2026-12-25T08:00:00.000Z",
      "noSignificantChange": false,
      "report": {
        "executiveSummary": "One new project.",
        "narratives": [],
        "changedProjects": [],
        "topInvestmentCandidates": ["prj_id-3"],
        "topTradingCandidates": [],
        "watchlistCandidates": [],
        "criticalRisks": [],
        "missingData": [],
        "screenedOut": []
      },
      "summary": "One new project."
    }
  ],
  "totalRuns": 2
}
```

**Errors:** Only the general errors above.

**Repeated call:** Read-only.

**Stores:** Nothing.

## `list_moonshot_projects`

Lists stored projects with links, status, scores and dates, newest change first. Call it before adding projects, so that you update known ones and do not re-suggest rejected ones. It includes REJECTED projects with statusReason. search accepts part of a name, or a website, GitHub or social URL, which finds the exact project. If truncated is true, filter or raise limit. Missing scores mean "not enough data", not zero. Read-only.

**Input**

| Field         | Type                                                                                                                             | Required | Meaning                                                                |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------- |
| `statuses`    | ("DISCOVERED" \| "PENDING_REVIEW" \| "RESEARCH" \| "WATCHLIST" \| "HIGH_PRIORITY" \| "RISK_ALERT" \| "REJECTED" \| "ARCHIVED")[] | no       | max 8 items                                                            |
| `narrative`   | string                                                                                                                           | no       | max 80 characters                                                      |
| `chain`       | string                                                                                                                           | no       | max 60 characters                                                      |
| `phase`       | "PRE_LAUNCH" \| "TESTNET" \| "PRE_TOKEN" \| "NEWLY_LAUNCHED" \| "EARLY_TRADABLE" \| "ESTABLISHED"                                | no       |                                                                        |
| `watchlisted` | boolean                                                                                                                          | no       |                                                                        |
| `search`      | string                                                                                                                           | no       | Part of a name, or a website, GitHub or social URL. max 200 characters |
| `limit`       | integer                                                                                                                          | no       | Default 200. ≥ 1, ≤ 500                                                |

**Output:** `{ projects: object[], total: number, truncated: boolean }`

**Example call**

```json
{
  "search": "https://acme-proofs.example"
}
```

**Example result** (shortened)

```json
{
  "projects": [
    {
      "id": "prj_id-3",
      "canonicalId": "web:acme-proofs.example",
      "name": "Acme Proofs",
      "website": "https://www.acme-proofs.example/",
      "githubUrl": "https://github.com/acme-proofs/prover",
      "socialUrls": [],
      "narratives": ["verifiable-ai"],
      "chains": ["base"],
      "projectPhase": "EARLY_TRADABLE",
      "status": "PENDING_REVIEW",
      "statusReason": "The launch was cancelled.",
      "watchlisted": false,
      "investmentScore": 70,
      "tradingScore": 70,
      "riskScore": 30,
      "evidenceConfidence": 91,
      "dataCoverage": 0.91,
      "activeResearchRunId": null,
      "lastDiscoveredAt": "2026-12-25T08:00:00.000Z",
      "updatedAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "total": 1,
  "truncated": false
}
```

**Errors:** VALIDATION (unknown chain, invalid URL).

**Repeated call:** Read-only.

**Stores:** Nothing.

## `get_moonshot_project`

Returns everything stored about one project: tokens, sources, observations, findings, latest score with reasoning, score history, user decisions and proposals. Call it before you update or research a project. Read-only.

**Input**

| Field       | Type   | Required | Meaning                                                             |
| ----------- | ------ | -------- | ------------------------------------------------------------------- |
| `projectId` | string | yes      | Project id returned by a tool. Never invent one. max 200 characters |

**Output:** `{ project: object, tokens: object[], sources: object[], observations: object[], findings: object[], latestScore: object, scoreHistory: object[], decisions: object[], proposals: object[] }`

**Example call**

```json
{
  "projectId": "prj_id-3"
}
```

**Example result** (shortened)

```json
{
  "project": {
    "id": "prj_id-3",
    "canonicalId": "web:acme-proofs.example",
    "nameKey": "acme-proofs",
    "name": "Acme Proofs",
    "description": "Verifies AI inference with zero-knowledge proofs.",
    "website": "https://www.acme-proofs.example/",
    "githubUrl": "https://github.com/acme-proofs/prover",
    "socialUrls": [],
    "narratives": ["verifiable-ai"],
    "chains": ["base"],
    "projectPhase": "EARLY_TRADABLE",
    "status": "HIGH_PRIORITY",
    "statusChangedBy": "agent",
    "watchlisted": false,
    "activeResearchRunId": null,
    "firstDiscoveryRunId": "disc_id-1",
    "revision": 1,
    "createdAt": "2026-12-25T08:00:00.000Z",
    "updatedAt": "2026-12-25T08:00:00.000Z",
    "lastDiscoveredAt": "2026-12-25T08:00:00.000Z",
    "investmentScore": 75,
    "tradingScore": 75,
    "riskScore": 25,
    "evidenceConfidence": 91,
    "dataCoverage": 0.91,
    "latestScoreId": "scr_2aa055c73cad829e9e81ca109a2f",
    "scoredAt": "2026-12-25T08:00:00.000Z",
    "latestResearchRunId": "res_id-19",
    "scoreChange": {
      "investment": 5,
      "trading": 5,
      "risk": -5
    },
    "latestProposalId": "prp_c5c84f2e07ca17e7c8e29f184913",
    "statusReason": "See the findings.",
    "lastResearchedAt": "2026-12-25T08:00:00.000Z"
  },
  "tokens": [
    {
      "id": "tok_base_6ffa9b24fd9a05446fb91fa2",
      "projectId": "prj_id-3",
      "symbol": "ACME",
      "chain": "base",
      "contractAddress": "0x1111111111111111111111111111111111111111",
      "addressCheck": "FORMAT_VALID",
      "launchStatus": "TRADABLE",
      "market": {
        "asOf": "2026-12-25T07:30:00.000Z",
        "sourceIds": ["src_42d2af1cc3bf5ec155e06abfaad4"],
        "marketCap": 12000000,
        "liquidityUsd": 2000000,
        "volume24hUsd": 500000
      },
      "revision": 1,
      "createdAt": "2026-12-25T08:00:00.000Z",
      "updatedAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "sources": [
    {
      "id": "src_42d2af1cc3bf5ec155e06abfaad4",
      "projectId": "prj_id-3",
      "runId": "disc_id-1",
      "type": "ON_CHAIN",
      "url": "https://basescan.org/token/0x1111111111111111111111111111111111111111",
      "retrievedAt": "2026-12-25T07:30:00.000Z",
      "evidenceStatus": "VERIFIED",
      "dataReference": "Pool liquidity 2,000,000 USD",
      "createdAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "observations": [
    {
      "runId": "disc_id-1",
      "projectId": "prj_id-3",
      "kind": "LIQUIDITY",
      "statement": "The main pool holds 2,000,000 USD.",
      "classification": "FACT",
      "sentiment": "POSITIVE",
      "sourceIds": ["src_42d2af1cc3bf5ec155e06abfaad4"],
      "observedAt": "2026-12-25T07:30:00.000Z",
      "id": "obs_08d59210adb642dbdf09055972a4",
      "createdAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "findings": [
    {
      "category": "TECHNOLOGY",
      "statement": "Checked TECHNOLOGY.",
      "classification": "FACT",
      "sentiment": "NEUTRAL",
      "confidence": 0.8,
      "sourceIds": ["src_dde6d160651cdaac179c0ada62bd"],
      "id": "fnd_ea13eba6498216d053a1bc9f0974",
      "projectId": "prj_id-3",
      "researchRunId": "res_id-19",
      "createdAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "latestScore": {
    "id": "scr_c08d576708b7945fbc2cd684f99d",
    "projectId": "prj_id-3",
    "runId": "disc_id-1",
    "scoreVersion": "v2",
    "investmentScore": 70,
    "tradingScore": 70,
    "riskScore": 30,
    "evidenceConfidence": 91,
    "discoveryDiversity": 20,
    "dataCoverage": 0.91,
    "coverage": {
      "investment": 0.74,
      "trading": 1,
      "risk": 1
    },
    "dimensions": {
      "investment": {
        "technology": {
          "score": 70,
          "reasoning": "Based on the linked evidence.",
          "evidenceIds": ["obs_08d59210adb642dbdf09055972a4"],
          "weight": 0.12
        }
      },
      "trading": {
        "momentum": {
          "score": 70,
          "reasoning": "Based on the linked evidence.",
          "evidenceIds": ["obs_08d59210adb642dbdf09055972a4"],
          "weight": 0.15
        }
      },
      "risk": {
        "security": {
          "score": 30,
          "reasoning": "Based on the linked evidence.",
          "evidenceIds": ["obs_08d59210adb642dbdf09055972a4"],
          "weight": 0.2
        }
      }
    },
    "createdAt": "2026-12-25T08:00:00.000Z"
  },
  "scoreHistory": [
    {
      "id": "scr_c08d576708b7945fbc2cd684f99d",
      "createdAt": "2026-12-25T08:00:00.000Z",
      "investmentScore": 70,
      "tradingScore": 70,
      "riskScore": 30,
      "evidenceConfidence": 91,
      "dataCoverage": 0.91
    }
  ],
  "decisions": [
    {
      "kind": "ADD_TO_WATCHLIST",
      "reason": "Mainnet launch is announced for next month.",
      "id": "dec_id-10",
      "projectId": "prj_id-3",
      "actor": {
        "type": "agent",
        "id": "grok_mcp"
      },
      "decidedAt": "2026-12-25T08:00:00.000Z",
      "scoreId": "scr_c08d576708b7945fbc2cd684f99d"
    }
  ],
  "proposals": [
    {
      "id": "prp_c5c84f2e07ca17e7c8e29f184913",
      "version": 1,
      "status": "PENDING_APPROVAL",
      "createdAt": "2026-12-25T08:00:00.000Z"
    }
  ]
}
```

**Errors:** NOT_FOUND.

**Repeated call:** Read-only.

**Stores:** Nothing.

## `upsert_moonshot_project`

Creates a project or updates the one that owns the given links. Needs a RUNNING run; only a discovery run can create projects, at most 3 per run. A new project needs a token that trades today (projectPhase NEWLY_LAUNCHED, EARLY_TRADABLE or ESTABLISHED), and at least one of website, githubUrl or socialUrls, because links identify it and names do not. Send the full current description on every call: name, description, narratives and projectPhase are replaced; omitted links are kept; chains and socialUrls are added. The earlier version is kept as a revision. outcome is CREATED, UPDATED or UNCHANGED. The status is never changed here. If possibleDuplicates is not empty, compare those projects before you save anything else.

**Input**

| Field           | Type                                                                                              | Required | Meaning                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------- |
| `runId`         | string                                                                                            | yes      | Id of the RUNNING run this write belongs to (disc_…, res_… or agt_…). max 200 characters              |
| `projectId`     | string                                                                                            | no       | Set when updating a project you found in the list. max 200 characters                                 |
| `name`          | string                                                                                            | yes      | max 120 characters                                                                                    |
| `description`   | string                                                                                            | yes      | What the project does, in your own words, without hype. max 1500 characters                           |
| `website`       | string                                                                                            | no       | min 8 characters, max 2000 characters                                                                 |
| `githubUrl`     | string                                                                                            | no       | Organisation or main repository. min 8 characters, max 2000 characters                                |
| `docsUrl`       | string                                                                                            | no       | min 8 characters, max 2000 characters                                                                 |
| `socialUrls`    | (string)[]                                                                                        | no       | Official accounts only. max 10 items, each max 2000 characters                                        |
| `narratives`    | (string)[]                                                                                        | yes      | min 1 items, max 8 items, each max 60 characters                                                      |
| `chains`        | (string)[]                                                                                        | yes      | Empty when the chain is not known yet. max 20 items, each max 60 characters                           |
| `projectPhase`  | "PRE_LAUNCH" \| "TESTNET" \| "PRE_TOKEN" \| "NEWLY_LAUNCHED" \| "EARLY_TRADABLE" \| "ESTABLISHED" | yes      | What you saw. New projects need NEWLY_LAUNCHED, EARLY_TRADABLE or ESTABLISHED: the token trades today |
| `changeSummary` | string                                                                                            | no       | What changed since the last run. max 500 characters                                                   |

**Output:** `{ persisted: boolean, projectId: string, outcome: string, project: object, possibleDuplicates: unknown[] }`

**Example call**

```json
{
  "runId": "disc_id-1",
  "name": "Acme Proofs",
  "description": "Verifies AI inference with zero-knowledge proofs.",
  "website": "https://www.acme-proofs.example/",
  "githubUrl": "https://github.com/acme-proofs/prover",
  "narratives": ["Verifiable AI"],
  "chains": ["Base"],
  "projectPhase": "EARLY_TRADABLE"
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "projectId": "prj_id-3",
  "outcome": "CREATED",
  "project": {
    "id": "prj_id-3",
    "canonicalId": "web:acme-proofs.example",
    "nameKey": "acme-proofs",
    "name": "Acme Proofs",
    "description": "Verifies AI inference with zero-knowledge proofs.",
    "website": "https://www.acme-proofs.example/",
    "githubUrl": "https://github.com/acme-proofs/prover",
    "socialUrls": [],
    "narratives": ["verifiable-ai"],
    "chains": ["base"],
    "projectPhase": "EARLY_TRADABLE",
    "status": "DISCOVERED",
    "statusChangedBy": "agent",
    "watchlisted": false,
    "activeResearchRunId": null,
    "firstDiscoveryRunId": "disc_id-1",
    "revision": 1,
    "createdAt": "2026-12-25T08:00:00.000Z",
    "updatedAt": "2026-12-25T08:00:00.000Z",
    "lastDiscoveredAt": "2026-12-25T08:00:00.000Z"
  },
  "possibleDuplicates": []
}
```

**Errors:** CONFLICT (links belong to different projects), NOT_FOUND (unknown projectId or run), VALIDATION (no link, unknown chain, new project without a tradable token), INVALID_STATE (run finished).

**Repeated call:** `outcome: "UNCHANGED"`. Links identify the project, so no second one is created.

**Stores:** moonshotProjects, moonshotProjectKeys, moonshotRevisions (on change), the run, moonshotActivity

## `upsert_moonshot_token`

Creates or updates one token of a project. Call it once per chain: the same token on two chains is two tokens. A token is identified by chain plus contractAddress, never by symbol. Copy the address from an official or on-chain source and never from memory. Only its format is checked. Omit contractAddress for tokens that are not launched. market holds figures of one moment and replaces the stored figures as a group; it needs asOf and sourceIds, so call save_moonshot_source first. Omit figures you do not have, never estimate. The earlier version is kept as a revision. Read warnings in the result.

**Input**

| Field                      | Type                                                      | Required | Meaning                                                                                                       |
| -------------------------- | --------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------- |
| `runId`                    | string                                                    | yes      | Id of the RUNNING run this write belongs to (disc_…, res_… or agt_…). max 200 characters                      |
| `projectId`                | string                                                    | yes      | Project id returned by a tool. Never invent one. max 200 characters                                           |
| `chain`                    | string                                                    | yes      | max 60 characters                                                                                             |
| `contractAddress`          | string                                                    | no       | Required for TRADABLE tokens unless isNative is true. max 300 characters                                      |
| `isNative`                 | boolean                                                   | no       | true for the native coin of a chain                                                                           |
| `symbol`                   | string                                                    | no       | Display only. Never identifies a token. max 30 characters                                                     |
| `name`                     | string                                                    | no       | max 120 characters                                                                                            |
| `launchStatus`             | "NOT_LAUNCHED" \| "PRE_LAUNCH" \| "TRADABLE" \| "UNKNOWN" | yes      | PRE_LAUNCH only when the project officially confirmed a token                                                 |
| `market`                   | object                                                    | no       | Figures from one point in time in USD. Omit figures you do not have                                           |
| `market.asOf`              | string                                                    | yes      | ISO 8601 date-time, e.g. 2026-12-25T08:00:00Z                                                                 |
| `market.sourceIds`         | (string)[]                                                | yes      | Ids returned by save_moonshot_source for the same project. min 1 items, max 20 items, each max 200 characters |
| `market.priceUsd`          | number                                                    | no       | ≥ 0                                                                                                           |
| `market.marketCap`         | number                                                    | no       | ≥ 0                                                                                                           |
| `market.fdv`               | number                                                    | no       | ≥ 0                                                                                                           |
| `market.circulatingSupply` | number                                                    | no       | ≥ 0                                                                                                           |
| `market.totalSupply`       | number                                                    | no       | ≥ 0                                                                                                           |
| `market.maxSupply`         | number                                                    | no       | ≥ 0                                                                                                           |
| `market.liquidityUsd`      | number                                                    | no       | ≥ 0                                                                                                           |
| `market.volume24hUsd`      | number                                                    | no       | ≥ 0                                                                                                           |
| `market.holderCount`       | integer                                                   | no       | ≥ 0                                                                                                           |

**Output:** `{ persisted: boolean, tokenId: string, outcome: string, token: object, warnings: unknown[] }`

**Example call**

```json
{
  "runId": "disc_id-1",
  "projectId": "prj_id-3",
  "chain": "base",
  "contractAddress": "0x1111111111111111111111111111111111111111",
  "symbol": "ACME",
  "launchStatus": "TRADABLE",
  "market": {
    "asOf": "2026-12-25T07:30:00Z",
    "sourceIds": ["src_42d2af1cc3bf5ec155e06abfaad4"],
    "liquidityUsd": 2000000,
    "volume24hUsd": 500000,
    "marketCap": 12000000
  }
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "tokenId": "tok_base_6ffa9b24fd9a05446fb91fa2",
  "outcome": "CREATED",
  "token": {
    "id": "tok_base_6ffa9b24fd9a05446fb91fa2",
    "projectId": "prj_id-3",
    "symbol": "ACME",
    "chain": "base",
    "contractAddress": "0x1111111111111111111111111111111111111111",
    "addressCheck": "FORMAT_VALID",
    "launchStatus": "TRADABLE",
    "market": {
      "asOf": "2026-12-25T07:30:00.000Z",
      "sourceIds": ["src_42d2af1cc3bf5ec155e06abfaad4"],
      "marketCap": 12000000,
      "liquidityUsd": 2000000,
      "volume24hUsd": 500000
    },
    "revision": 1,
    "createdAt": "2026-12-25T08:00:00.000Z",
    "updatedAt": "2026-12-25T08:00:00.000Z"
  },
  "warnings": []
}
```

**Errors:** VALIDATION (address does not fit the chain, TRADABLE without address), CONFLICT (token belongs to another project), NOT_FOUND, INVALID_STATE.

**Repeated call:** The same chain and address always hit the same token; without changes: `UNCHANGED`.

**Stores:** moonshotTokens, moonshotRevisions (on change), the project, the run

## `save_moonshot_source`

Stores a source that supports a concrete statement or figure about a project. Call it BEFORE saving observations, findings or market figures and use the returned source.id there. Give evidenceExcerpt (exact passage) or dataReference (metric or query). evidenceStatus: VERIFIED only for facts you checked against an independent source; PROJECT_REPORTED for claims by the project; UNVERIFIED for anything else; CONTRADICTED when another source disagrees. OFFICIAL_WEBSITE, DOCUMENTATION, SOCIAL and press releases can only be VERIFIED with confirmedBySourceId of an independent VERIFIED source. Sources are never changed: if the assessment changes, save a new one. Repeating the same call returns the stored source with created false.

**Input**

| Field                 | Type                                                                                                                            | Required | Meaning                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| `runId`               | string                                                                                                                          | yes      | Id of the RUNNING run this write belongs to (disc_…, res_… or agt_…). max 200 characters         |
| `projectId`           | string                                                                                                                          | yes      | Project id returned by a tool. Never invent one. max 200 characters                              |
| `type`                | "OFFICIAL_WEBSITE" \| "DOCUMENTATION" \| "GITHUB" \| "SOCIAL" \| "ON_CHAIN" \| "MARKET_DATA" \| "RESEARCH" \| "NEWS" \| "OTHER" | yes      |                                                                                                  |
| `url`                 | string                                                                                                                          | yes      | min 8 characters, max 2000 characters                                                            |
| `title`               | string                                                                                                                          | no       | max 300 characters                                                                               |
| `publishedAt`         | string                                                                                                                          | no       | Omit when unknown                                                                                |
| `retrievedAt`         | string                                                                                                                          | yes      | When you read the source                                                                         |
| `evidenceStatus`      | "VERIFIED" \| "PROJECT_REPORTED" \| "UNVERIFIED" \| "CONTRADICTED"                                                              | yes      |                                                                                                  |
| `evidenceExcerpt`     | string                                                                                                                          | no       | Exact passage that supports the statement. max 1500 characters                                   |
| `dataReference`       | string                                                                                                                          | no       | Metric or query, if there is no text passage. max 500 characters                                 |
| `confirmedBySourceId` | string                                                                                                                          | no       | Independent source that confirms a project claim; needed to mark it VERIFIED. max 200 characters |

**Output:** `{ persisted: boolean, source: object, created: boolean }`

**Example call**

```json
{
  "runId": "disc_id-1",
  "projectId": "prj_id-3",
  "type": "ON_CHAIN",
  "url": "https://basescan.org/token/0x1111111111111111111111111111111111111111",
  "retrievedAt": "2026-12-25T07:30:00Z",
  "evidenceStatus": "VERIFIED",
  "dataReference": "Pool liquidity 2,000,000 USD"
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "source": {
    "id": "src_42d2af1cc3bf5ec155e06abfaad4",
    "projectId": "prj_id-3",
    "runId": "disc_id-1",
    "type": "ON_CHAIN",
    "url": "https://basescan.org/token/0x1111111111111111111111111111111111111111",
    "retrievedAt": "2026-12-25T07:30:00.000Z",
    "evidenceStatus": "VERIFIED",
    "dataReference": "Pool liquidity 2,000,000 USD",
    "createdAt": "2026-12-25T08:00:00.000Z"
  },
  "created": true
}
```

**Errors:** VALIDATION, NOT_FOUND, INVALID_STATE.

**Repeated call:** The same content returns the stored record with `created: false`.

**Stores:** moonshotSources, the run

## `save_moonshot_observation`

Stores one statement about a project from a discovery or monitoring run: unlocks, holders, on-chain or developer activity, team, investors, catalysts, risks, open questions. In a research run use save_moonshot_research_finding for conclusions and this tool for measured values. classification: FACT needs a VERIFIED source; PROJECT_CLAIM (the project says so), EXTERNAL_OBSERVATION (others say so, not verified) and INTERPRETATION (your conclusion) need any source; HYPOTHESIS and OPEN_QUESTION may have none. Save sources first. The returned observation.id is the evidence for save_moonshot_score. Always adds, never overwrites; repeating returns the stored one.

**Input**

| Field            | Type                                                                                                                                                                                                                               | Required | Meaning                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| `runId`          | string                                                                                                                                                                                                                             | yes      | Id of the RUNNING run this write belongs to (disc_…, res_… or agt_…). max 200 characters         |
| `projectId`      | string                                                                                                                                                                                                                             | yes      | Project id returned by a tool. Never invent one. max 200 characters                              |
| `kind`           | "TOKEN_UNLOCKS" \| "HOLDER_DISTRIBUTION" \| "ONCHAIN_ACTIVITY" \| "DEVELOPER_ACTIVITY" \| "SOCIAL_MOMENTUM" \| "MARKET" \| "LIQUIDITY" \| "PRODUCT" \| "TEAM" \| "INVESTORS" \| "CATALYST" \| "RISK" \| "OPEN_QUESTION" \| "OTHER" | yes      |                                                                                                  |
| `statement`      | string                                                                                                                                                                                                                             | yes      | One checkable statement. max 1000 characters                                                     |
| `classification` | "FACT" \| "PROJECT_CLAIM" \| "EXTERNAL_OBSERVATION" \| "INTERPRETATION" \| "HYPOTHESIS"                                                                                                                                            | yes      |                                                                                                  |
| `sentiment`      | "POSITIVE" \| "NEGATIVE" \| "NEUTRAL"                                                                                                                                                                                              | yes      |                                                                                                  |
| `sourceIds`      | (string)[]                                                                                                                                                                                                                         | yes      | Ids returned by save_moonshot_source for the same project. max 20 items, each max 200 characters |
| `metric`         | object                                                                                                                                                                                                                             | no       | The figure behind the statement, if there is one                                                 |
| `metric.name`    | string                                                                                                                                                                                                                             | yes      | max 80 characters                                                                                |
| `metric.value`   | number                                                                                                                                                                                                                             | yes      |                                                                                                  |
| `metric.unit`    | string                                                                                                                                                                                                                             | yes      | max 30 characters                                                                                |
| `observedAt`     | string                                                                                                                                                                                                                             | yes      | ISO 8601 date-time, e.g. 2026-12-25T08:00:00Z                                                    |

**Output:** `{ persisted: boolean, observation: object, created: boolean }`

**Example call**

```json
{
  "runId": "disc_id-1",
  "projectId": "prj_id-3",
  "kind": "LIQUIDITY",
  "statement": "The main pool holds 2,000,000 USD.",
  "classification": "FACT",
  "sentiment": "POSITIVE",
  "sourceIds": ["src_42d2af1cc3bf5ec155e06abfaad4"],
  "observedAt": "2026-12-25T07:30:00Z"
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "observation": {
    "runId": "disc_id-1",
    "projectId": "prj_id-3",
    "kind": "LIQUIDITY",
    "statement": "The main pool holds 2,000,000 USD.",
    "classification": "FACT",
    "sentiment": "POSITIVE",
    "sourceIds": ["src_42d2af1cc3bf5ec155e06abfaad4"],
    "observedAt": "2026-12-25T07:30:00.000Z",
    "id": "obs_08d59210adb642dbdf09055972a4",
    "createdAt": "2026-12-25T08:00:00.000Z"
  },
  "created": true
}
```

**Errors:** VALIDATION, NOT_FOUND (source of another project), INVALID_STATE.

**Repeated call:** The same content returns the stored record with `created: false`.

**Stores:** moonshotObservations, the run

## `save_moonshot_score`

Stores your ratings per dimension; the SERVER calculates the totals with fixed weights. Never calculate or report totals yourself. Rate 0–100. For investment and trading higher is better, for risk higher is riskier. Each rated dimension needs reasoning and evidenceIds (obs_… or fnd_… of this project). Without data use score null or omit the dimension. A total is published only when at least 50% of its weight has data. investment.team counts only with TEAM evidence, investment.adoption only with a usage figure (ADOPTION finding, or ONCHAIN_ACTIVITY or PRODUCT observation with metric). Investment ratings that rest only on social media are lowered to 40. evidenceConfidence falls with every missing rating. Every score is a new record; old scores stay. A project that was DISCOVERED becomes PENDING_REVIEW. Read notes in the result for lowered or missing scores.

**Input**

| Field                          | Type   | Required | Meaning                                                                                  |
| ------------------------------ | ------ | -------- | ---------------------------------------------------------------------------------------- |
| `runId`                        | string | yes      | Id of the RUNNING run this write belongs to (disc_…, res_… or agt_…). max 200 characters |
| `projectId`                    | string | yes      | Project id returned by a tool. Never invent one. max 200 characters                      |
| `investment`                   | object | yes      | 0–100, higher is better                                                                  |
| `investment.technology`        | Rating | no       |                                                                                          |
| `investment.team`              | Rating | no       |                                                                                          |
| `investment.product`           | Rating | no       |                                                                                          |
| `investment.adoption`          | Rating | no       |                                                                                          |
| `investment.developerActivity` | Rating | no       |                                                                                          |
| `investment.market`            | Rating | no       |                                                                                          |
| `investment.tokenomics`        | Rating | no       |                                                                                          |
| `investment.competition`       | Rating | no       |                                                                                          |
| `investment.valuation`         | Rating | no       |                                                                                          |
| `investment.earlyOpportunity`  | Rating | no       |                                                                                          |
| `trading`                      | object | yes      | 0–100, higher is better; executionRisk 100 means easy to execute                         |
| `trading.momentum`             | Rating | no       |                                                                                          |
| `trading.volume`               | Rating | no       |                                                                                          |
| `trading.liquidity`            | Rating | no       |                                                                                          |
| `trading.marketStructure`      | Rating | no       |                                                                                          |
| `trading.socialMomentum`       | Rating | no       |                                                                                          |
| `trading.catalysts`            | Rating | no       |                                                                                          |
| `trading.holderDistribution`   | Rating | no       |                                                                                          |
| `trading.executionRisk`        | Rating | no       |                                                                                          |
| `risk`                         | object | yes      | 0–100, higher is RISKIER                                                                 |
| `risk.security`                | Rating | no       |                                                                                          |
| `risk.liquidity`               | Rating | no       |                                                                                          |
| `risk.holderConcentration`     | Rating | no       |                                                                                          |
| `risk.tokenDilution`           | Rating | no       |                                                                                          |
| `risk.teamTransparency`        | Rating | no       |                                                                                          |
| `risk.regulatory`              | Rating | no       |                                                                                          |
| `risk.volatility`              | Rating | no       |                                                                                          |

**Output:** `{ persisted: boolean, score: object, created: boolean, notes: string[] }`

**Example call**

```json
{
  "runId": "disc_id-1",
  "projectId": "prj_id-3",
  "investment": {
    "technology": {
      "score": 70,
      "reasoning": "Based on the linked evidence.",
      "evidenceIds": ["obs_08d59210adb642dbdf09055972a4"]
    }
  },
  "trading": {
    "momentum": {
      "score": 70,
      "reasoning": "Based on the linked evidence.",
      "evidenceIds": ["obs_08d59210adb642dbdf09055972a4"]
    }
  },
  "risk": {
    "security": {
      "score": 30,
      "reasoning": "Based on the linked evidence.",
      "evidenceIds": ["obs_08d59210adb642dbdf09055972a4"]
    }
  }
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "score": {
    "id": "scr_c08d576708b7945fbc2cd684f99d",
    "projectId": "prj_id-3",
    "runId": "disc_id-1",
    "scoreVersion": "v2",
    "investmentScore": 70,
    "tradingScore": 70,
    "riskScore": 30,
    "evidenceConfidence": 91,
    "discoveryDiversity": 20,
    "dataCoverage": 0.91,
    "coverage": {
      "investment": 0.74,
      "trading": 1,
      "risk": 1
    },
    "dimensions": {
      "investment": {
        "technology": {
          "score": 70,
          "reasoning": "Based on the linked evidence.",
          "evidenceIds": ["obs_08d59210adb642dbdf09055972a4"],
          "weight": 0.12
        }
      },
      "trading": {
        "momentum": {
          "score": 70,
          "reasoning": "Based on the linked evidence.",
          "evidenceIds": ["obs_08d59210adb642dbdf09055972a4"],
          "weight": 0.15
        }
      },
      "risk": {
        "security": {
          "score": 30,
          "reasoning": "Based on the linked evidence.",
          "evidenceIds": ["obs_08d59210adb642dbdf09055972a4"],
          "weight": 0.2
        }
      }
    },
    "createdAt": "2026-12-25T08:00:00.000Z"
  },
  "created": true,
  "notes": [
    "investment.team: Not counted: needs evidence about the people (observation kind or finding category TEAM)."
  ]
}
```

**Errors:** VALIDATION (rating without evidence), NOT_FOUND (unknown evidence), INVALID_STATE.

**Repeated call:** The same content returns the stored record with `created: false`.

**Stores:** moonshotScores, totals and status on moonshotProjects, the run

## `list_pending_research_approvals`

Shows where approvals stand. approvedWaitingForAgent: research the user approved in the app and you should start with start_moonshot_research, oldest first. running: already in progress. waitingForUserDecision: projects the user has not decided on; do NOT research them in depth. You cannot approve anything yourself. Read-only.

**Input**

No fields: send `{}`.

**Output:** `{ approvedWaitingForAgent: object[], running: unknown[], waitingForUserDecision: unknown[] }`

**Example call**

```json
{}
```

**Example result** (shortened)

```json
{
  "approvedWaitingForAgent": [
    {
      "runId": "res_id-19",
      "projectId": "prj_id-3",
      "projectName": "Acme Proofs",
      "researchType": "INITIAL_DUE_DILIGENCE",
      "attempt": 1
    }
  ],
  "running": [],
  "waitingForUserDecision": []
}
```

**Errors:** Only the general errors above.

**Repeated call:** Read-only.

**Stores:** Nothing.

## `start_moonshot_research`

Starts the due diligence the user approved for a project. Take projectId from approvedWaitingForAgent of list_pending_research_approvals. Without an approval it fails with FORBIDDEN; then stop, because only the user can approve, in the app. If the research is already running, started is false: continue only if you started it in this conversation. Returns runId (needed for all research writes), requiredCategories, a possible question from the user in run.focus, and nextSteps.

**Input**

| Field       | Type   | Required | Meaning                                                             |
| ----------- | ------ | -------- | ------------------------------------------------------------------- |
| `projectId` | string | yes      | Project id returned by a tool. Never invent one. max 200 characters |

**Output:** `{ persisted: boolean, project: object, requiredCategories: string[], runId: string, started: boolean, run: object, nextSteps: string[] }`

**Example call**

```json
{
  "projectId": "prj_id-3"
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "project": {
    "id": "prj_id-3",
    "canonicalId": "web:acme-proofs.example",
    "nameKey": "acme-proofs",
    "name": "Acme Proofs",
    "description": "Verifies AI inference with zero-knowledge proofs.",
    "website": "https://www.acme-proofs.example/",
    "githubUrl": "https://github.com/acme-proofs/prover",
    "socialUrls": [],
    "narratives": ["verifiable-ai"],
    "chains": ["base"],
    "projectPhase": "EARLY_TRADABLE",
    "status": "RESEARCH",
    "statusChangedBy": "user",
    "watchlisted": false,
    "activeResearchRunId": "res_id-19",
    "firstDiscoveryRunId": "disc_id-1",
    "revision": 1,
    "createdAt": "2026-12-25T08:00:00.000Z",
    "updatedAt": "2026-12-25T08:00:00.000Z",
    "lastDiscoveredAt": "2026-12-25T08:00:00.000Z",
    "investmentScore": 70,
    "tradingScore": 70,
    "riskScore": 30,
    "evidenceConfidence": 91,
    "dataCoverage": 0.91,
    "latestScoreId": "scr_c08d576708b7945fbc2cd684f99d",
    "scoredAt": "2026-12-25T08:00:00.000Z",
    "latestResearchRunId": "res_id-19"
  },
  "requiredCategories": ["TECHNOLOGY"],
  "runId": "res_id-19",
  "started": true,
  "run": {
    "id": "res_id-19",
    "projectId": "prj_id-3",
    "projectName": "Acme Proofs",
    "status": "RUNNING",
    "researchType": "INITIAL_DUE_DILIGENCE",
    "approvalDecisionId": "dec_id-18",
    "attempt": 1,
    "requestedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "findingsCount": 0,
    "sourceCount": 0,
    "coveredCategories": [],
    "uncoveredCategories": [],
    "sourcesQueried": [],
    "sourcesFailed": [],
    "reportVersion": 0,
    "missingInformation": [],
    "errors": [],
    "dispatch": {
      "status": "NOT_CONFIGURED",
      "detail": "test",
      "at": "2026-12-25T08:00:00.000Z"
    },
    "startedAt": "2026-12-25T08:00:00.000Z"
  },
  "nextSteps": ["Load what is known with get_moonshot_project and get_project_research_history."]
}
```

**Errors:** Only the general errors above.

**Repeated call:** While the research is running: the same run with `started: false`.

**Stores:** moonshotResearchRuns, moonshotActivity

## `get_moonshot_research`

Returns one research run with its findings, sources, reports, scores and proposals. Use it to check which categories are still missing. Read-only.

**Input**

| Field   | Type   | Required | Meaning            |
| ------- | ------ | -------- | ------------------ |
| `runId` | string | yes      | max 200 characters |

**Output:** `{ run: object, findings: object[], sources: object[], reports: object[], scores: object[], proposals: object[] }`

**Example call**

```json
{
  "runId": "res_id-19"
}
```

**Example result** (shortened)

```json
{
  "run": {
    "id": "res_id-19",
    "projectId": "prj_id-3",
    "projectName": "Acme Proofs",
    "status": "COMPLETED",
    "researchType": "INITIAL_DUE_DILIGENCE",
    "approvalDecisionId": "dec_id-18",
    "attempt": 1,
    "requestedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "findingsCount": 10,
    "sourceCount": 1,
    "coveredCategories": ["TECHNOLOGY"],
    "uncoveredCategories": [],
    "sourcesQueried": ["github"],
    "sourcesFailed": [],
    "reportVersion": 1,
    "missingInformation": [],
    "errors": [],
    "dispatch": {
      "status": "NOT_CONFIGURED",
      "detail": "test",
      "at": "2026-12-25T08:00:00.000Z"
    },
    "startedAt": "2026-12-25T08:00:00.000Z",
    "latestReportId": "rep_0e347abfdb60aae9c7a741f59cf5",
    "investmentThesis": "Proof demand grows with AI usage.",
    "riskSummary": "Token unlocks in March.",
    "outcome": "PROPOSE_INVESTMENT",
    "completedAt": "2026-12-25T08:00:00.000Z"
  },
  "findings": [
    {
      "category": "TECHNOLOGY",
      "statement": "Checked TECHNOLOGY.",
      "classification": "FACT",
      "sentiment": "NEUTRAL",
      "confidence": 0.8,
      "sourceIds": ["src_dde6d160651cdaac179c0ada62bd"],
      "id": "fnd_ea13eba6498216d053a1bc9f0974",
      "projectId": "prj_id-3",
      "researchRunId": "res_id-19",
      "createdAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "sources": [
    {
      "id": "src_dde6d160651cdaac179c0ada62bd",
      "projectId": "prj_id-3",
      "runId": "res_id-19",
      "type": "ON_CHAIN",
      "url": "https://basescan.org/token/0x1111111111111111111111111111111111111111",
      "retrievedAt": "2026-12-25T07:30:00.000Z",
      "evidenceStatus": "VERIFIED",
      "dataReference": "Pool liquidity 2,000,000 USD",
      "createdAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "reports": [
    {
      "investmentThesis": "Proof demand grows with AI usage.",
      "riskSummary": "Token unlocks in March.",
      "opportunities": ["First mover"],
      "risks": ["Unlocks"],
      "openQuestions": [],
      "verdicts": {
        "goodProject": "YES",
        "goodToken": "UNKNOWN",
        "goodEntryPrice": "YES",
        "goodTradingOpportunity": "NO",
        "sufficientLiquidity": "YES",
        "acceptableRisk": "YES"
      },
      "outcome": "PROPOSE_INVESTMENT",
      "outcomeReason": "See the findings.",
      "id": "rep_0e347abfdb60aae9c7a741f59cf5",
      "projectId": "prj_id-3",
      "researchRunId": "res_id-19",
      "version": 1,
      "createdAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "scores": [
    {
      "id": "scr_2aa055c73cad829e9e81ca109a2f",
      "projectId": "prj_id-3",
      "runId": "res_id-19",
      "scoreVersion": "v2",
      "investmentScore": 75,
      "tradingScore": 75,
      "riskScore": 25,
      "evidenceConfidence": 91,
      "discoveryDiversity": 20,
      "dataCoverage": 0.91,
      "coverage": {
        "investment": 0.74,
        "trading": 1,
        "risk": 1
      },
      "dimensions": {
        "investment": {
          "technology": {
            "score": 75,
            "reasoning": "Based on the linked evidence.",
            "evidenceIds": ["fnd_bb5461aea4703405fe5ae70dfa2d"],
            "weight": 0.12
          }
        },
        "trading": {
          "momentum": {
            "score": 75,
            "reasoning": "Based on the linked evidence.",
            "evidenceIds": ["fnd_bb5461aea4703405fe5ae70dfa2d"],
            "weight": 0.15
          }
        },
        "risk": {
          "security": {
            "score": 25,
            "reasoning": "Based on the linked evidence.",
            "evidenceIds": ["fnd_bb5461aea4703405fe5ae70dfa2d"],
            "weight": 0.2
          }
        }
      },
      "previousScoreId": "scr_c08d576708b7945fbc2cd684f99d",
      "createdAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "proposals": [
    {
      "tokenId": "tok_base_6ffa9b24fd9a05446fb91fa2",
      "thesis": "Proof demand grows with AI usage.",
      "horizon": "LONG_TERM",
      "positionSizePct": 2,
      "budgetUsd": 1000,
      "rationale": "Small first position.",
      "opportunities": ["First mover"],
      "risks": ["Unlocks"],
      "invalidationConditions": ["Usage falls for two months"],
      "id": "prp_c5c84f2e07ca17e7c8e29f184913",
      "projectId": "prj_id-3",
      "projectName": "Acme Proofs",
      "tokenSymbol": "ACME",
      "chain": "base",
      "contractAddress": "0x1111111111111111111111111111111111111111",
      "researchRunId": "res_id-19",
      "reportId": "rep_0e347abfdb60aae9c7a741f59cf5",
      "scoreId": "scr_2aa055c73cad829e9e81ca109a2f",
      "version": 1,
      "liquidityCheck": {
        "liquidityUsd": 2000000,
        "volume24hUsd": 500000,
        "asOf": "2026-12-25T07:30:00.000Z",
        "budgetToLiquidityPct": 0.05,
        "status": "PASS",
        "reason": "The budget is small compared to the liquidity."
      },
      "tradingReadiness": {
        "status": "READY",
        "reason": "The token is tradable and has known liquidity."
      },
      "investmentScore": 75,
      "tradingScore": 75,
      "riskScore": 25,
      "evidenceConfidence": 91,
      "createdAt": "2026-12-25T08:00:00.000Z",
      "expiresAt": "2027-01-01T08:00:00.000Z",
      "parametersHash": "7fa5d82b706fa5c3d17c8fdc1d9f9ec0773d2bacd9453d89c065d7acadaebf54",
      "status": "PENDING_APPROVAL",
      "executionStatus": "DISABLED"
    }
  ]
}
```

**Errors:** NOT_FOUND.

**Repeated call:** Read-only.

**Stores:** Nothing.

## `save_moonshot_research_finding`

Stores one finding of a RUNNING research run. The project comes from the run. Save sources first. One statement per finding. FACT needs a VERIFIED source; PROJECT_CLAIM (the project says so), EXTERNAL_OBSERVATION (others say so, not verified) and INTERPRETATION (your conclusion) need any source; HYPOTHESIS may have none. Record negative findings as carefully as positive ones. If a category cannot be answered, do not invent a finding; name the gap in missingInformation when completing. Always adds, never overwrites; repeating returns the stored finding.

**Input**

| Field            | Type                                                                                                                                                   | Required | Meaning                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------ |
| `runId`          | string                                                                                                                                                 | yes      | Id of the RUNNING research run (res_…). max 200 characters                                       |
| `category`       | "TECHNOLOGY" \| "TEAM" \| "PRODUCT" \| "ADOPTION" \| "TOKENOMICS" \| "MARKET" \| "DEVELOPERS" \| "COMPETITION" \| "VALUATION" \| "SECURITY" \| "OTHER" | yes      |                                                                                                  |
| `statement`      | string                                                                                                                                                 | yes      | One checkable statement. max 1000 characters                                                     |
| `classification` | "FACT" \| "PROJECT_CLAIM" \| "EXTERNAL_OBSERVATION" \| "INTERPRETATION" \| "HYPOTHESIS"                                                                | yes      |                                                                                                  |
| `sentiment`      | "POSITIVE" \| "NEGATIVE" \| "NEUTRAL"                                                                                                                  | yes      |                                                                                                  |
| `confidence`     | number                                                                                                                                                 | yes      | ≥ 0, ≤ 1                                                                                         |
| `sourceIds`      | (string)[]                                                                                                                                             | yes      | Ids returned by save_moonshot_source for the same project. max 20 items, each max 200 characters |

**Output:** `{ persisted: boolean, finding: object, created: boolean }`

**Example call**

```json
{
  "runId": "res_id-19",
  "category": "TECHNOLOGY",
  "statement": "Checked TECHNOLOGY.",
  "classification": "FACT",
  "sentiment": "NEUTRAL",
  "confidence": 0.8,
  "sourceIds": ["src_dde6d160651cdaac179c0ada62bd"]
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "finding": {
    "category": "TECHNOLOGY",
    "statement": "Checked TECHNOLOGY.",
    "classification": "FACT",
    "sentiment": "NEUTRAL",
    "confidence": 0.8,
    "sourceIds": ["src_dde6d160651cdaac179c0ada62bd"],
    "id": "fnd_ea13eba6498216d053a1bc9f0974",
    "projectId": "prj_id-3",
    "researchRunId": "res_id-19",
    "createdAt": "2026-12-25T08:00:00.000Z"
  },
  "created": true
}
```

**Errors:** VALIDATION, NOT_FOUND, INVALID_STATE (run finished, or stopped because the user rejected the project).

**Repeated call:** The same content returns the stored record with `created: false`.

**Stores:** moonshotFindings, moonshotResearchRuns

## `save_moonshot_research_report`

Stores investment thesis, risks, verdicts and outcome of a RUNNING research run. Call it after findings and score. Judge the verdicts separately: a good project is not automatically a good token, entry price or trade. outcome: PROPOSE_INVESTMENT, WATCH, UNSUITABLE or RISK_ALERT; no outcome is preferred. Calling it again adds a new version and keeps the old ones.

**Input**

| Field                             | Type                                                            | Required | Meaning                                                            |
| --------------------------------- | --------------------------------------------------------------- | -------- | ------------------------------------------------------------------ |
| `runId`                           | string                                                          | yes      | Id of the RUNNING research run (res_…). max 200 characters         |
| `investmentThesis`                | string                                                          | yes      | Also state it when the thesis is negative. max 4000 characters     |
| `riskSummary`                     | string                                                          | yes      | max 3000 characters                                                |
| `opportunities`                   | (string)[]                                                      | yes      | max 15 items, each max 500 characters                              |
| `risks`                           | (string)[]                                                      | yes      | min 1 items, max 20 items, each max 500 characters                 |
| `openQuestions`                   | (string)[]                                                      | yes      | max 20 items, each max 500 characters                              |
| `verdicts`                        | object                                                          | yes      |                                                                    |
| `verdicts.goodProject`            | "YES" \| "NO" \| "UNKNOWN"                                      | yes      |                                                                    |
| `verdicts.goodToken`              | "YES" \| "NO" \| "UNKNOWN"                                      | yes      |                                                                    |
| `verdicts.goodEntryPrice`         | "YES" \| "NO" \| "UNKNOWN"                                      | yes      |                                                                    |
| `verdicts.goodTradingOpportunity` | "YES" \| "NO" \| "UNKNOWN"                                      | yes      |                                                                    |
| `verdicts.sufficientLiquidity`    | "YES" \| "NO" \| "UNKNOWN"                                      | yes      |                                                                    |
| `verdicts.acceptableRisk`         | "YES" \| "NO" \| "UNKNOWN"                                      | yes      |                                                                    |
| `outcome`                         | "PROPOSE_INVESTMENT" \| "WATCH" \| "UNSUITABLE" \| "RISK_ALERT" | yes      | PROPOSE_INVESTMENT is never required. UNSUITABLE is a valid result |
| `outcomeReason`                   | string                                                          | yes      | max 1000 characters                                                |

**Output:** `{ persisted: boolean, report: object, created: boolean }`

**Example call**

```json
{
  "runId": "res_id-19",
  "investmentThesis": "Proof demand grows with AI usage.",
  "riskSummary": "Token unlocks in March.",
  "opportunities": ["First mover"],
  "risks": ["Unlocks"],
  "openQuestions": [],
  "verdicts": {
    "goodProject": "YES",
    "goodToken": "UNKNOWN",
    "goodEntryPrice": "YES",
    "goodTradingOpportunity": "NO",
    "sufficientLiquidity": "YES",
    "acceptableRisk": "YES"
  },
  "outcome": "PROPOSE_INVESTMENT",
  "outcomeReason": "See the findings."
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "report": {
    "investmentThesis": "Proof demand grows with AI usage.",
    "riskSummary": "Token unlocks in March.",
    "opportunities": ["First mover"],
    "risks": ["Unlocks"],
    "openQuestions": [],
    "verdicts": {
      "goodProject": "YES",
      "goodToken": "UNKNOWN",
      "goodEntryPrice": "YES",
      "goodTradingOpportunity": "NO",
      "sufficientLiquidity": "YES",
      "acceptableRisk": "YES"
    },
    "outcome": "PROPOSE_INVESTMENT",
    "outcomeReason": "See the findings.",
    "id": "rep_0e347abfdb60aae9c7a741f59cf5",
    "projectId": "prj_id-3",
    "researchRunId": "res_id-19",
    "version": 1,
    "createdAt": "2026-12-25T08:00:00.000Z"
  },
  "created": true
}
```

**Errors:** INVALID_STATE (no findings, run finished), NOT_FOUND.

**Repeated call:** The same content returns the stored record with `created: false`. Other content creates the next version.

**Stores:** moonshotResearchReports, moonshotResearchRuns

## `complete_moonshot_research`

Ends a research run. Needs a saved report. The server sets COMPLETED, or PARTIAL when a required category has no finding, a source failed or errors is not empty. The project status follows the report: PROPOSE_INVESTMENT → HIGH_PRIORITY, WATCH → WATCHLIST, RISK_ALERT → RISK_ALERT, UNSUITABLE → PENDING_REVIEW, where the user decides about rejecting it. Repeating returns the stored run.

**Input**

| Field                | Type       | Required | Meaning                                                                                                                |
| -------------------- | ---------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| `runId`              | string     | yes      | max 200 characters                                                                                                     |
| `sourcesQueried`     | (string)[] | yes      | Source ids from requiredSources, or a short name. Only sources you really opened. max 60 items, each max 80 characters |
| `sourcesFailed`      | (string)[] | yes      | Source ids from requiredSources, or a short name. Only sources you really opened. max 60 items, each max 80 characters |
| `missingInformation` | (string)[] | yes      | max 30 items, each max 500 characters                                                                                  |
| `errors`             | (string)[] | no       | max 30 items, default [], each max 500 characters                                                                      |

**Output:** `{ persisted: boolean, run: object, projectStatus: string, alreadyFinished: boolean }`

**Example call**

```json
{
  "runId": "res_id-19",
  "sourcesQueried": ["github"],
  "sourcesFailed": [],
  "missingInformation": []
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "run": {
    "id": "res_id-19",
    "projectId": "prj_id-3",
    "projectName": "Acme Proofs",
    "status": "COMPLETED",
    "researchType": "INITIAL_DUE_DILIGENCE",
    "approvalDecisionId": "dec_id-18",
    "attempt": 1,
    "requestedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "findingsCount": 10,
    "sourceCount": 1,
    "coveredCategories": ["TECHNOLOGY"],
    "uncoveredCategories": [],
    "sourcesQueried": ["github"],
    "sourcesFailed": [],
    "reportVersion": 1,
    "missingInformation": [],
    "errors": [],
    "dispatch": {
      "status": "NOT_CONFIGURED",
      "detail": "test",
      "at": "2026-12-25T08:00:00.000Z"
    },
    "startedAt": "2026-12-25T08:00:00.000Z",
    "latestReportId": "rep_0e347abfdb60aae9c7a741f59cf5",
    "investmentThesis": "Proof demand grows with AI usage.",
    "riskSummary": "Token unlocks in March.",
    "outcome": "PROPOSE_INVESTMENT",
    "completedAt": "2026-12-25T08:00:00.000Z"
  },
  "projectStatus": "HIGH_PRIORITY",
  "alreadyFinished": false
}
```

**Errors:** INVALID_STATE (no report, run failed), NOT_FOUND.

**Repeated call:** Returns the stored run with `alreadyFinished: true`.

**Stores:** moonshotResearchRuns, moonshotProjects, moonshotActivity

## `fail_moonshot_research`

Ends a research run that cannot be finished. Saved findings are kept. With retryable true a new attempt is queued under the same approval, at most 3 attempts in total; retryRunId is null when none is left, and the project goes back to the user for review.

**Input**

| Field       | Type    | Required | Meaning                                                                   |
| ----------- | ------- | -------- | ------------------------------------------------------------------------- |
| `runId`     | string  | yes      | max 200 characters                                                        |
| `error`     | string  | yes      | What went wrong, in one or two sentences. max 1000 characters             |
| `retryable` | boolean | yes      | true for temporary problems: a new attempt is queued (at most 3 in total) |

**Output:** `{ persisted: boolean, run: object, retryRunId: string }`

**Example call**

```json
{
  "runId": "res_id-36",
  "error": "The block explorer did not answer.",
  "retryable": true
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "run": {
    "id": "res_id-36",
    "projectId": "prj_id-6",
    "projectName": "Copy Coin",
    "status": "FAILED",
    "researchType": "INITIAL_DUE_DILIGENCE",
    "approvalDecisionId": "dec_id-35",
    "attempt": 1,
    "requestedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "findingsCount": 0,
    "sourceCount": 0,
    "coveredCategories": [],
    "uncoveredCategories": [],
    "sourcesQueried": [],
    "sourcesFailed": [],
    "reportVersion": 0,
    "missingInformation": [],
    "errors": ["The block explorer did not answer."],
    "dispatch": {
      "status": "NOT_CONFIGURED",
      "detail": "test",
      "at": "2026-12-25T08:00:00.000Z"
    },
    "startedAt": "2026-12-25T08:00:00.000Z",
    "completedAt": "2026-12-25T08:00:00.000Z"
  },
  "retryRunId": "res_id-39"
}
```

**Errors:** NOT_FOUND, INVALID_STATE (run already finished).

**Repeated call:** Returns the failed run; no further attempt is queued (`retryRunId: null`).

**Stores:** moonshotResearchRuns, moonshotProjects, moonshotActivity

## `get_project_research_history`

Returns all research runs, reports and user decisions of a project, newest first. Call it before new research, to see what changed and what the user asked. Read-only.

**Input**

| Field       | Type   | Required | Meaning                                                             |
| ----------- | ------ | -------- | ------------------------------------------------------------------- |
| `projectId` | string | yes      | Project id returned by a tool. Never invent one. max 200 characters |

**Output:** `{ projectId: string, projectName: string, projectStatus: string, runs: object[], reports: object[], decisions: object[] }`

**Example call**

```json
{
  "projectId": "prj_id-3"
}
```

**Example result** (shortened)

```json
{
  "projectId": "prj_id-3",
  "projectName": "Acme Proofs",
  "projectStatus": "HIGH_PRIORITY",
  "runs": [
    {
      "id": "res_id-19",
      "projectId": "prj_id-3",
      "projectName": "Acme Proofs",
      "status": "COMPLETED",
      "researchType": "INITIAL_DUE_DILIGENCE",
      "approvalDecisionId": "dec_id-18",
      "attempt": 1,
      "requestedAt": "2026-12-25T08:00:00.000Z",
      "lastActivityAt": "2026-12-25T08:00:00.000Z",
      "findingsCount": 10,
      "sourceCount": 1,
      "coveredCategories": ["TECHNOLOGY"],
      "uncoveredCategories": [],
      "sourcesQueried": ["github"],
      "sourcesFailed": [],
      "reportVersion": 1,
      "missingInformation": [],
      "errors": [],
      "dispatch": {
        "status": "NOT_CONFIGURED",
        "detail": "test",
        "at": "2026-12-25T08:00:00.000Z"
      },
      "startedAt": "2026-12-25T08:00:00.000Z",
      "latestReportId": "rep_0e347abfdb60aae9c7a741f59cf5",
      "investmentThesis": "Proof demand grows with AI usage.",
      "riskSummary": "Token unlocks in March.",
      "outcome": "PROPOSE_INVESTMENT",
      "completedAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "reports": [
    {
      "investmentThesis": "Proof demand grows with AI usage.",
      "riskSummary": "Token unlocks in March.",
      "opportunities": ["First mover"],
      "risks": ["Unlocks"],
      "openQuestions": [],
      "verdicts": {
        "goodProject": "YES",
        "goodToken": "UNKNOWN",
        "goodEntryPrice": "YES",
        "goodTradingOpportunity": "NO",
        "sufficientLiquidity": "YES",
        "acceptableRisk": "YES"
      },
      "outcome": "PROPOSE_INVESTMENT",
      "outcomeReason": "See the findings.",
      "id": "rep_0e347abfdb60aae9c7a741f59cf5",
      "projectId": "prj_id-3",
      "researchRunId": "res_id-19",
      "version": 1,
      "createdAt": "2026-12-25T08:00:00.000Z"
    }
  ],
  "decisions": [
    {
      "kind": "ADD_TO_WATCHLIST",
      "reason": "Mainnet launch is announced for next month.",
      "id": "dec_id-10",
      "projectId": "prj_id-3",
      "actor": {
        "type": "agent",
        "id": "grok_mcp"
      },
      "decidedAt": "2026-12-25T08:00:00.000Z",
      "scoreId": "scr_c08d576708b7945fbc2cd684f99d"
    }
  ]
}
```

**Errors:** NOT_FOUND.

**Repeated call:** Read-only.

**Stores:** Nothing.

## `reject_moonshot_project`

Sorts out a weak or fraudulent NEW candidate during a discovery run, with a reason the user can check later. The project stays stored. It fails with FORBIDDEN for projects that the user decided on, watches or approved for research. Repeating returns the stored project.

**Input**

| Field       | Type   | Required | Meaning                                                                                  |
| ----------- | ------ | -------- | ---------------------------------------------------------------------------------------- |
| `projectId` | string | yes      | Project id returned by a tool. Never invent one. max 200 characters                      |
| `runId`     | string | yes      | Id of the RUNNING run this write belongs to (disc_…, res_… or agt_…). max 200 characters |
| `reason`    | string | yes      | max 1000 characters                                                                      |

**Output:** `{ persisted: boolean, project: object }`

**Example call**

```json
{
  "runId": "disc_id-1",
  "projectId": "prj_id-6",
  "reason": "The website copies another project and names no team."
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "project": {
    "id": "prj_id-6",
    "canonicalId": "web:copy-coin.example",
    "nameKey": "copy-coin",
    "name": "Copy Coin",
    "description": "Verifies AI inference with zero-knowledge proofs.",
    "website": "https://copy-coin.example/",
    "socialUrls": [],
    "narratives": ["verifiable-ai"],
    "chains": ["base"],
    "projectPhase": "EARLY_TRADABLE",
    "status": "REJECTED",
    "statusChangedBy": "agent",
    "watchlisted": false,
    "activeResearchRunId": null,
    "firstDiscoveryRunId": "disc_id-1",
    "revision": 1,
    "createdAt": "2026-12-25T08:00:00.000Z",
    "updatedAt": "2026-12-25T08:00:00.000Z",
    "lastDiscoveredAt": "2026-12-25T08:00:00.000Z",
    "statusReason": "The website copies another project and names no team."
  }
}
```

**Errors:** FORBIDDEN, NOT_FOUND, INVALID_STATE.

**Repeated call:** Returns the rejected project.

**Stores:** moonshotProjects, moonshotDecisions, moonshotActivity

## `add_moonshot_project_to_watchlist`

Puts a project on the watchlist, recorded as your suggestion. Use it for projects worth following that are not ready for research. It does not approve anything. Repeating changes nothing.

**Input**

| Field       | Type   | Required | Meaning                                                             |
| ----------- | ------ | -------- | ------------------------------------------------------------------- |
| `projectId` | string | yes      | Project id returned by a tool. Never invent one. max 200 characters |
| `reason`    | string | yes      | max 500 characters                                                  |

**Output:** `{ persisted: boolean, project: object }`

**Example call**

```json
{
  "projectId": "prj_id-3",
  "reason": "Mainnet launch is announced for next month."
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "project": {
    "id": "prj_id-3",
    "canonicalId": "web:acme-proofs.example",
    "nameKey": "acme-proofs",
    "name": "Acme Proofs",
    "description": "Verifies AI inference with zero-knowledge proofs.",
    "website": "https://www.acme-proofs.example/",
    "githubUrl": "https://github.com/acme-proofs/prover",
    "socialUrls": [],
    "narratives": ["verifiable-ai"],
    "chains": ["base"],
    "projectPhase": "EARLY_TRADABLE",
    "status": "WATCHLIST",
    "statusChangedBy": "agent",
    "watchlisted": true,
    "activeResearchRunId": null,
    "firstDiscoveryRunId": "disc_id-1",
    "revision": 1,
    "createdAt": "2026-12-25T08:00:00.000Z",
    "updatedAt": "2026-12-25T08:00:00.000Z",
    "lastDiscoveredAt": "2026-12-25T08:00:00.000Z",
    "investmentScore": 70,
    "tradingScore": 70,
    "riskScore": 30,
    "evidenceConfidence": 91,
    "dataCoverage": 0.91,
    "latestScoreId": "scr_c08d576708b7945fbc2cd684f99d",
    "scoredAt": "2026-12-25T08:00:00.000Z",
    "statusReason": "Mainnet launch is announced for next month.",
    "watchlistedAt": "2026-12-25T08:00:00.000Z",
    "watchlistedBy": "agent"
  }
}
```

**Errors:** FORBIDDEN (rejected project), NOT_FOUND.

**Repeated call:** Changes nothing.

**Stores:** moonshotProjects, moonshotDecisions, moonshotActivity

## `remove_moonshot_project_from_watchlist`

Removes a project that YOU added to the watchlist. Projects the user added can only be removed by the user (FORBIDDEN). Repeating changes nothing.

**Input**

| Field       | Type   | Required | Meaning                                                             |
| ----------- | ------ | -------- | ------------------------------------------------------------------- |
| `projectId` | string | yes      | Project id returned by a tool. Never invent one. max 200 characters |
| `reason`    | string | yes      | max 500 characters                                                  |

**Output:** `{ persisted: boolean, project: object }`

**Example call**

```json
{
  "projectId": "prj_id-3",
  "reason": "The launch was cancelled."
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "project": {
    "id": "prj_id-3",
    "canonicalId": "web:acme-proofs.example",
    "nameKey": "acme-proofs",
    "name": "Acme Proofs",
    "description": "Verifies AI inference with zero-knowledge proofs.",
    "website": "https://www.acme-proofs.example/",
    "githubUrl": "https://github.com/acme-proofs/prover",
    "socialUrls": [],
    "narratives": ["verifiable-ai"],
    "chains": ["base"],
    "projectPhase": "EARLY_TRADABLE",
    "status": "PENDING_REVIEW",
    "statusChangedBy": "agent",
    "watchlisted": false,
    "activeResearchRunId": null,
    "firstDiscoveryRunId": "disc_id-1",
    "revision": 1,
    "createdAt": "2026-12-25T08:00:00.000Z",
    "updatedAt": "2026-12-25T08:00:00.000Z",
    "lastDiscoveredAt": "2026-12-25T08:00:00.000Z",
    "investmentScore": 70,
    "tradingScore": 70,
    "riskScore": 30,
    "evidenceConfidence": 91,
    "dataCoverage": 0.91,
    "latestScoreId": "scr_c08d576708b7945fbc2cd684f99d",
    "scoredAt": "2026-12-25T08:00:00.000Z",
    "statusReason": "The launch was cancelled."
  }
}
```

**Errors:** FORBIDDEN, NOT_FOUND.

**Repeated call:** Changes nothing.

**Stores:** moonshotProjects, moonshotDecisions, moonshotActivity

## `create_investment_proposal`

Creates a proposal that the USER approves or rejects in the app. You cannot approve it, and nothing is bought. Needs a research run whose latest report has the outcome PROPOSE_INVESTMENT, a score saved in that run, and a stored token with a contract. The server adds liquidity check, trading readiness, scores, version and expiry date. A stored proposal cannot be edited: calling again with other values creates a new version and withdraws the pending one. Repeating the same call returns the stored proposal.

**Input**

| Field                    | Type                                         | Required | Meaning                                                                                          |
| ------------------------ | -------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| `runId`                  | string                                       | yes      | Research run (res_…) whose latest report says PROPOSE_INVESTMENT. max 200 characters             |
| `tokenId`                | string                                       | yes      | Token id returned by upsert_moonshot_token. max 200 characters                                   |
| `thesis`                 | string                                       | yes      | max 3000 characters                                                                              |
| `horizon`                | "SHORT_TERM" \| "MEDIUM_TERM" \| "LONG_TERM" | yes      |                                                                                                  |
| `positionSizePct`        | number                                       | yes      | Share of the crypto portfolio in %. > 0, ≤ 100                                                   |
| `budgetUsd`              | number                                       | yes      | > 0, ≤ 1000000                                                                                   |
| `rationale`              | string                                       | yes      | Why this size and this time. max 2000 characters                                                 |
| `entryConditions`        | string                                       | no       | max 1000 characters                                                                              |
| `opportunities`          | (string)[]                                   | yes      | min 1 items, max 15 items, each max 500 characters                                               |
| `risks`                  | (string)[]                                   | yes      | min 1 items, max 20 items, each max 500 characters                                               |
| `invalidationConditions` | (string)[]                                   | yes      | Observable events that make the thesis wrong. min 1 items, max 15 items, each max 500 characters |
| `validForDays`           | integer                                      | no       | ≥ 1, ≤ 30, default 7                                                                             |

**Output:** `{ persisted: boolean, proposal: object, created: boolean, supersededProposalId: null }`

**Example call**

```json
{
  "runId": "res_id-19",
  "tokenId": "tok_base_6ffa9b24fd9a05446fb91fa2",
  "thesis": "Proof demand grows with AI usage.",
  "horizon": "LONG_TERM",
  "positionSizePct": 2,
  "budgetUsd": 1000,
  "rationale": "Small first position.",
  "opportunities": ["First mover"],
  "risks": ["Unlocks"],
  "invalidationConditions": ["Usage falls for two months"]
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "proposal": {
    "tokenId": "tok_base_6ffa9b24fd9a05446fb91fa2",
    "thesis": "Proof demand grows with AI usage.",
    "horizon": "LONG_TERM",
    "positionSizePct": 2,
    "budgetUsd": 1000,
    "rationale": "Small first position.",
    "opportunities": ["First mover"],
    "risks": ["Unlocks"],
    "invalidationConditions": ["Usage falls for two months"],
    "id": "prp_c5c84f2e07ca17e7c8e29f184913",
    "projectId": "prj_id-3",
    "projectName": "Acme Proofs",
    "tokenSymbol": "ACME",
    "chain": "base",
    "contractAddress": "0x1111111111111111111111111111111111111111",
    "researchRunId": "res_id-19",
    "reportId": "rep_0e347abfdb60aae9c7a741f59cf5",
    "scoreId": "scr_2aa055c73cad829e9e81ca109a2f",
    "version": 1,
    "liquidityCheck": {
      "liquidityUsd": 2000000,
      "volume24hUsd": 500000,
      "asOf": "2026-12-25T07:30:00.000Z",
      "budgetToLiquidityPct": 0.05,
      "status": "PASS",
      "reason": "The budget is small compared to the liquidity."
    },
    "tradingReadiness": {
      "status": "READY",
      "reason": "The token is tradable and has known liquidity."
    },
    "investmentScore": 75,
    "tradingScore": 75,
    "riskScore": 25,
    "evidenceConfidence": 91,
    "createdAt": "2026-12-25T08:00:00.000Z",
    "expiresAt": "2027-01-01T08:00:00.000Z",
    "parametersHash": "7fa5d82b706fa5c3d17c8fdc1d9f9ec0773d2bacd9453d89c065d7acadaebf54",
    "status": "PENDING_APPROVAL",
    "executionStatus": "DISABLED"
  },
  "created": true,
  "supersededProposalId": null
}
```

**Errors:** INVALID_STATE, NOT_FOUND.

**Repeated call:** The same content returns the stored record with `created: false`. This also holds for a decided or expired proposal: to propose again, change the content.

**Stores:** moonshotProposals, moonshotProjects, moonshotActivity

## `get_investment_proposal`

Returns one proposal with status and the reason of the user decision. Read-only.

**Input**

| Field        | Type   | Required | Meaning            |
| ------------ | ------ | -------- | ------------------ |
| `proposalId` | string | yes      | max 200 characters |

**Output:** `{ proposal: object }`

**Example call**

```json
{
  "proposalId": "prp_c5c84f2e07ca17e7c8e29f184913"
}
```

**Example result** (shortened)

```json
{
  "proposal": {
    "tokenId": "tok_base_6ffa9b24fd9a05446fb91fa2",
    "thesis": "Proof demand grows with AI usage.",
    "horizon": "LONG_TERM",
    "positionSizePct": 2,
    "budgetUsd": 1000,
    "rationale": "Small first position.",
    "opportunities": ["First mover"],
    "risks": ["Unlocks"],
    "invalidationConditions": ["Usage falls for two months"],
    "id": "prp_c5c84f2e07ca17e7c8e29f184913",
    "projectId": "prj_id-3",
    "projectName": "Acme Proofs",
    "tokenSymbol": "ACME",
    "chain": "base",
    "contractAddress": "0x1111111111111111111111111111111111111111",
    "researchRunId": "res_id-19",
    "reportId": "rep_0e347abfdb60aae9c7a741f59cf5",
    "scoreId": "scr_2aa055c73cad829e9e81ca109a2f",
    "version": 1,
    "liquidityCheck": {
      "liquidityUsd": 2000000,
      "volume24hUsd": 500000,
      "asOf": "2026-12-25T07:30:00.000Z",
      "budgetToLiquidityPct": 0.05,
      "status": "PASS",
      "reason": "The budget is small compared to the liquidity."
    },
    "tradingReadiness": {
      "status": "READY",
      "reason": "The token is tradable and has known liquidity."
    },
    "investmentScore": 75,
    "tradingScore": 75,
    "riskScore": 25,
    "evidenceConfidence": 91,
    "createdAt": "2026-12-25T08:00:00.000Z",
    "expiresAt": "2027-01-01T08:00:00.000Z",
    "parametersHash": "7fa5d82b706fa5c3d17c8fdc1d9f9ec0773d2bacd9453d89c065d7acadaebf54",
    "status": "PENDING_APPROVAL",
    "executionStatus": "DISABLED"
  }
}
```

**Errors:** NOT_FOUND.

**Repeated call:** Read-only.

**Stores:** Nothing.

## `list_investment_proposals`

Lists proposals, newest first, optionally of one project or only pending ones. Check it before creating a proposal. Read-only.

**Input**

| Field         | Type    | Required | Meaning                                                             |
| ------------- | ------- | -------- | ------------------------------------------------------------------- |
| `projectId`   | string  | no       | Project id returned by a tool. Never invent one. max 200 characters |
| `onlyPending` | boolean | no       |                                                                     |

**Output:** `{ proposals: object[] }`

**Example call**

```json
{
  "onlyPending": true
}
```

**Example result** (shortened)

```json
{
  "proposals": [
    {
      "tokenId": "tok_base_6ffa9b24fd9a05446fb91fa2",
      "thesis": "Proof demand grows with AI usage.",
      "horizon": "LONG_TERM",
      "positionSizePct": 2,
      "budgetUsd": 1000,
      "rationale": "Small first position.",
      "opportunities": ["First mover"],
      "risks": ["Unlocks"],
      "invalidationConditions": ["Usage falls for two months"],
      "id": "prp_c5c84f2e07ca17e7c8e29f184913",
      "projectId": "prj_id-3",
      "projectName": "Acme Proofs",
      "tokenSymbol": "ACME",
      "chain": "base",
      "contractAddress": "0x1111111111111111111111111111111111111111",
      "researchRunId": "res_id-19",
      "reportId": "rep_0e347abfdb60aae9c7a741f59cf5",
      "scoreId": "scr_2aa055c73cad829e9e81ca109a2f",
      "version": 1,
      "liquidityCheck": {
        "liquidityUsd": 2000000,
        "volume24hUsd": 500000,
        "asOf": "2026-12-25T07:30:00.000Z",
        "budgetToLiquidityPct": 0.05,
        "status": "PASS",
        "reason": "The budget is small compared to the liquidity."
      },
      "tradingReadiness": {
        "status": "READY",
        "reason": "The token is tradable and has known liquidity."
      },
      "investmentScore": 75,
      "tradingScore": 75,
      "riskScore": 25,
      "evidenceConfidence": 91,
      "createdAt": "2026-12-25T08:00:00.000Z",
      "expiresAt": "2027-01-01T08:00:00.000Z",
      "parametersHash": "7fa5d82b706fa5c3d17c8fdc1d9f9ec0773d2bacd9453d89c065d7acadaebf54",
      "status": "PENDING_APPROVAL",
      "executionStatus": "DISABLED"
    }
  ]
}
```

**Errors:** Only the general errors above.

**Repeated call:** Read-only.

**Stores:** Nothing.

## `list_moonshot_agents`

Lists the logical agent roles with purpose, enabled flag and last run. The roles are tasks for you, not programs on this server. The execution agent is disabled. Read-only.

**Input**

No fields: send `{}`.

**Output:** `{ agents: object[] }`

**Example call**

```json
{}
```

**Example result** (shortened)

```json
{
  "agents": [
    {
      "id": "discovery",
      "name": "Discovery Agent",
      "purpose": "Finds new projects and updates known ones.",
      "enabled": true,
      "runs": "discovery",
      "lastRun": {
        "runId": "disc_id-1",
        "agentId": "discovery",
        "status": "COMPLETED",
        "task": "Find new projects and update known ones",
        "startedAt": "2026-12-25T08:00:00.000Z",
        "completedAt": "2026-12-25T08:00:00.000Z",
        "result": "One new project.",
        "errors": []
      }
    }
  ]
}
```

**Errors:** Only the general errors above.

**Repeated call:** Read-only.

**Stores:** Nothing.

## `get_moonshot_agent_run`

Returns status, task, result and errors of any run id (disc_…, res_… or agt_…). Read-only.

**Input**

| Field   | Type   | Required | Meaning            |
| ------- | ------ | -------- | ------------------ |
| `runId` | string | yes      | max 200 characters |

**Output:** `{ run: object }`

**Example call**

```json
{
  "runId": "agt_id-23"
}
```

**Example result** (shortened)

```json
{
  "run": {
    "runId": "agt_id-23",
    "agentId": "onchain",
    "status": "RUNNING",
    "task": "Check holders and contract rights",
    "projectId": "prj_id-3",
    "startedAt": "2026-12-25T08:00:00.000Z",
    "errors": []
  }
}
```

**Errors:** NOT_FOUND.

**Repeated call:** Read-only.

**Stores:** Nothing.

## `start_moonshot_agent_run`

Records that you begin a task in one agent role, so the user can follow it. It does not start a program: you do the work. technology, onchain, market and investment need parentRunId of a RUNNING research run, and their data is saved under that research runId. monitoring needs no parent and may save observations, sources and scores under its own agt_ id. For discovery and research use their own start tools. execution is disabled. An active run of the same role and project is returned with created false. Always end it with complete_moonshot_agent_run or fail_moonshot_agent_run.

**Input**

| Field         | Type                                                                                                              | Required | Meaning                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------- |
| `agentId`     | "discovery" \| "research" \| "technology" \| "onchain" \| "market" \| "investment" \| "monitoring" \| "execution" | yes      |                                                                                                   |
| `task`        | string                                                                                                            | yes      | max 500 characters                                                                                |
| `projectId`   | string                                                                                                            | no       | Project id returned by a tool. Never invent one. max 200 characters                               |
| `parentRunId` | string                                                                                                            | no       | RUNNING research run; required for technology, onchain, market and investment. max 200 characters |

**Output:** `{ persisted: boolean, runId: string, created: boolean, run: object }`

**Example call**

```json
{
  "agentId": "onchain",
  "task": "Check holders and contract rights",
  "parentRunId": "res_id-19"
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "runId": "agt_id-23",
  "created": true,
  "run": {
    "id": "agt_id-23",
    "agentId": "onchain",
    "status": "RUNNING",
    "projectId": "prj_id-3",
    "parentRunId": "res_id-19",
    "task": "Check holders and contract rights",
    "startedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "errors": []
  }
}
```

**Errors:** FORBIDDEN, VALIDATION, NOT_FOUND, INVALID_STATE.

**Repeated call:** An active run of the same role, project and parent comes back with `created: false`.

**Stores:** moonshotAgentRuns, moonshotActivity

## `complete_moonshot_agent_run`

Ends an agt_ run with a short result. The status is COMPLETED, or PARTIAL when errors is not empty.

**Input**

| Field    | Type       | Required | Meaning                                           |
| -------- | ---------- | -------- | ------------------------------------------------- |
| `runId`  | string     | yes      | max 200 characters                                |
| `result` | string     | yes      | max 3000 characters                               |
| `errors` | (string)[] | no       | max 30 items, default [], each max 500 characters |

**Output:** `{ persisted: boolean, run: object }`

**Example call**

```json
{
  "runId": "agt_id-23",
  "result": "The ten largest holders own 31% of the supply."
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "run": {
    "id": "agt_id-23",
    "agentId": "onchain",
    "status": "COMPLETED",
    "projectId": "prj_id-3",
    "parentRunId": "res_id-19",
    "task": "Check holders and contract rights",
    "startedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "errors": [],
    "result": "The ten largest holders own 31% of the supply.",
    "completedAt": "2026-12-25T08:00:00.000Z"
  }
}
```

**Errors:** NOT_FOUND, INVALID_STATE (already ended differently).

**Repeated call:** Returns the stored run.

**Stores:** moonshotAgentRuns, moonshotActivity

## `fail_moonshot_agent_run`

Ends an agt_ run that could not be finished and stores the error for the user.

**Input**

| Field   | Type   | Required | Meaning                                                       |
| ------- | ------ | -------- | ------------------------------------------------------------- |
| `runId` | string | yes      | max 200 characters                                            |
| `error` | string | yes      | What went wrong, in one or two sentences. max 1000 characters |

**Output:** `{ persisted: boolean, run: object }`

**Example call**

```json
{
  "runId": "agt_id-26",
  "error": "The block explorer did not answer."
}
```

**Example result** (shortened)

```json
{
  "persisted": true,
  "run": {
    "id": "agt_id-26",
    "agentId": "monitoring",
    "status": "FAILED",
    "task": "Check watched projects",
    "startedAt": "2026-12-25T08:00:00.000Z",
    "lastActivityAt": "2026-12-25T08:00:00.000Z",
    "errors": ["The block explorer did not answer."],
    "completedAt": "2026-12-25T08:00:00.000Z"
  }
}
```

**Errors:** NOT_FOUND, INVALID_STATE (already ended differently).

**Repeated call:** Returns the stored run.

**Stores:** moonshotAgentRuns, moonshotActivity

## `get_moonshot_agent_run_history`

Lists runs of all agents or of one agent, newest first, with results and errors. Read-only.

**Input**

| Field     | Type                                                                                                              | Required | Meaning                |
| --------- | ----------------------------------------------------------------------------------------------------------------- | -------- | ---------------------- |
| `agentId` | "discovery" \| "research" \| "technology" \| "onchain" \| "market" \| "investment" \| "monitoring" \| "execution" | no       |                        |
| `limit`   | integer                                                                                                           | no       | Default 20. ≥ 1, ≤ 100 |

**Output:** `{ runs: object[] }`

**Example call**

```json
{
  "agentId": "onchain",
  "limit": 5
}
```

**Example result** (shortened)

```json
{
  "runs": [
    {
      "runId": "agt_id-23",
      "agentId": "onchain",
      "status": "COMPLETED",
      "task": "Check holders and contract rights",
      "projectId": "prj_id-3",
      "startedAt": "2026-12-25T08:00:00.000Z",
      "completedAt": "2026-12-25T08:00:00.000Z",
      "result": "The ten largest holders own 31% of the supply.",
      "errors": []
    }
  ]
}
```

**Errors:** Only the general errors above.

**Repeated call:** Read-only.

**Stores:** Nothing.
