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

{{TOOLS}}
