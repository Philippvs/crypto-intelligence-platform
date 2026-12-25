import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { z } from 'zod'

import {
  completeAgentRun,
  failAgentRun,
  getAgentRun,
  getAgentRunHistory,
  listAgents,
  startAgentRun,
} from '../domain/moonshot/agentRuns'
import type { MoonshotContext } from '../domain/moonshot/context'
import { rejectProjectAsAgent, setWatchlistAsAgent } from '../domain/moonshot/decisions'
import {
  completeDiscoveryRun,
  failDiscoveryRun,
  getDiscoveryHistory,
  getDiscoveryRun,
  startDiscoveryRun,
} from '../domain/moonshot/discovery'
import { MoonshotError } from '../domain/moonshot/errors'
import { saveFinding, saveObservation, saveScore, saveSource } from '../domain/moonshot/evidence'
import * as inputs from '../domain/moonshot/inputs'
import {
  getProjectDetails,
  listProjects,
  upsertProject,
  upsertToken,
} from '../domain/moonshot/projects'
import { createProposal, getProposal, listProposals } from '../domain/moonshot/proposals'
import {
  completeResearch,
  failResearch,
  getResearch,
  getResearchHistory,
  listPendingResearch,
  saveResearchReport,
  startResearch,
} from '../domain/moonshot/research'
import { MOONSHOT_TOOLS as TOOL } from './constants'
import { errorToolResult, jsonToolResult } from './toolResult'

type ToolSpec<Schema extends z.ZodObject> = {
  title: string
  description: string
  schema: Schema
  /** Write tools confirm with `persisted: true`; nothing else means "saved". */
  writes: boolean
  run: (input: z.output<Schema>) => Promise<object>
}

export function toErrorResult(name: string, writes: boolean, error: unknown) {
  if (error instanceof MoonshotError) {
    return errorToolResult(`[${error.code}] ${error.message}${writes ? ' Nothing was saved.' : ''}`)
  }
  console.error(`[mcp] ${name} failed`, error instanceof Error ? error.message : 'unknown')
  return errorToolResult(
    writes
      ? '[INTERNAL] The server failed. Do not assume that the data was saved. Repeat exactly the same call: repeating is safe.'
      : '[INTERNAL] The server failed. Try again.',
  )
}

/** Thin adapter: schemas and rules live in the domain, this file only explains and forwards. */
export function registerMoonshotTools(server: McpServer, ctx: MoonshotContext): void {
  const register = <Schema extends z.ZodObject>(name: string, spec: ToolSpec<Schema>): void => {
    const handler = async (input: z.output<Schema>) => {
      try {
        const result = await spec.run(input)
        return jsonToolResult(spec.writes ? { persisted: true, ...result } : result)
      } catch (error) {
        return toErrorResult(name, spec.writes, error)
      }
    }
    server.registerTool<z.ZodObject, z.ZodObject>(
      name,
      {
        title: spec.title,
        description: spec.description,
        inputSchema: spec.schema,
        annotations: {
          readOnlyHint: !spec.writes,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      // The SDK validates with spec.schema before it calls the handler.
      (input) => handler(input as z.output<Schema>),
    )
  }

  /* Discovery */

  register(TOOL.startDiscovery, {
    title: 'Start Moonshot discovery run',
    description:
      'Starts a discovery run. Call it FIRST in every discovery routine; all writes need the runId it returns. For the daily routine set idempotencyKey to "daily-YYYY-MM-DD". Only one discovery run can be active: if one is running, or the key has already finished, no new run is created and created is false. Then follow nextSteps, which may tell you to stop. Runs without any write for 3 hours are ended as FAILED. Returns runId, created, run, nextSteps, focusProjects (the strongest known projects with their missingRatings; work on them first), maxNewProjects, requiredSources (places you can search with your own tools; use those that help) and suggestedNarratives.',
    schema: inputs.startDiscoverySchema,
    writes: true,
    run: (input) => startDiscoveryRun(ctx, input),
  })

  register(TOOL.getDiscovery, {
    title: 'Get Moonshot discovery run',
    description:
      'Returns one discovery run with status, counters, sources, errors and report. Use it to check your progress or to read an earlier report. Read-only. Error: NOT_FOUND.',
    schema: inputs.runIdSchema,
    writes: false,
    run: async ({ runId }) => ({ run: await getDiscoveryRun(ctx, runId) }),
  })

  register(TOOL.completeDiscovery, {
    title: 'Complete Moonshot discovery run',
    description:
      'Ends a discovery run and stores its report. Call it LAST, after all projects, sources, observations and scores are saved: a finished run accepts no more data. The server counts projects itself and sets the status: COMPLETED, or PARTIAL when sourcesFailed or errors is not empty. Put sources you have no access to into sourcesUnavailable, not sourcesFailed. Top candidates are at most 3 project ids, best first, with a score of at least 65 and a risk of at most 60. Candidates in every list need a stored token that is TRADABLE. List every candidate you checked but did not save in report.screenedOut. If nothing relevant changed, set noSignificantChange true and start your reply with "NO SIGNIFICANT CHANGE". Repeating the call returns the stored run unchanged. Errors: NOT_FOUND (unknown run or project id), VALIDATION (candidate too weak, without score or without tradable token, no source queried), INVALID_STATE (run failed).',
    schema: inputs.completeDiscoverySchema,
    writes: true,
    run: (input) => completeDiscoveryRun(ctx, input),
  })

  register(TOOL.failDiscovery, {
    title: 'Fail Moonshot discovery run',
    description:
      'Ends a discovery run that cannot continue, for example when no source can be reached. Data saved so far is kept. If you could work with some sources, use complete_moonshot_discovery_run with sourcesFailed instead. After a failure the same idempotencyKey may be started again. Errors: NOT_FOUND, INVALID_STATE (run already finished).',
    schema: inputs.failRunSchema,
    writes: true,
    run: async (input) => ({ run: await failDiscoveryRun(ctx, input) }),
  })

  register(TOOL.discoveryHistory, {
    title: 'Get Moonshot discovery history',
    description:
      'Returns earlier discovery runs, newest first, with report, counters and errors. Call it right after starting a run, to see what was already reported. Your conversation history is not a replacement for it. Read-only.',
    schema: inputs.historySchema,
    writes: false,
    run: ({ limit }) => getDiscoveryHistory(ctx, limit),
  })

  register(TOOL.listProjects, {
    title: 'List Moonshot projects',
    description:
      'Lists stored projects with links, status, scores and dates, newest change first. Call it before adding projects, so that you update known ones and do not re-suggest rejected ones. It includes REJECTED projects with statusReason. search accepts part of a name, or a website, GitHub or social URL, which finds the exact project. If truncated is true, filter or raise limit. Missing scores mean "not enough data", not zero. Read-only. Error: VALIDATION (unknown chain, invalid URL).',
    schema: inputs.listProjectsSchema,
    writes: false,
    run: (input) => listProjects(ctx, input),
  })

  register(TOOL.getProject, {
    title: 'Get Moonshot project',
    description:
      'Returns everything stored about one project: tokens, sources, observations, findings, latest score with reasoning, score history, user decisions and proposals. Call it before you update or research a project. Read-only. Error: NOT_FOUND.',
    schema: inputs.projectIdSchema,
    writes: false,
    run: ({ projectId }) => getProjectDetails(ctx, projectId),
  })

  register(TOOL.upsertProject, {
    title: 'Create or update Moonshot project',
    description:
      'Creates a project or updates the one that owns the given links. Needs a RUNNING run; only a discovery run can create projects, at most 3 per run. A new project needs a token that trades today (projectPhase NEWLY_LAUNCHED, EARLY_TRADABLE or ESTABLISHED), and at least one of website, githubUrl or socialUrls, because links identify it and names do not. Send the full current description on every call: name, description, narratives and projectPhase are replaced; omitted links are kept; chains and socialUrls are added. The earlier version is kept as a revision. outcome is CREATED, UPDATED or UNCHANGED. The status is never changed here. If possibleDuplicates is not empty, compare those projects before you save anything else. Errors: CONFLICT (links belong to different projects), NOT_FOUND (unknown projectId or run), VALIDATION (no link, unknown chain, new project without a tradable token), INVALID_STATE (run finished).',
    schema: inputs.upsertProjectSchema,
    writes: true,
    run: (input) => upsertProject(ctx, input),
  })

  register(TOOL.upsertToken, {
    title: 'Create or update Moonshot token',
    description:
      'Creates or updates one token of a project. Call it once per chain: the same token on two chains is two tokens. A token is identified by chain plus contractAddress, never by symbol. Copy the address from an official or on-chain source and never from memory. Only its format is checked. Omit contractAddress for tokens that are not launched. market holds figures of one moment and replaces the stored figures as a group; it needs asOf and sourceIds, so call save_moonshot_source first. Omit figures you do not have, never estimate. The earlier version is kept as a revision. Read warnings in the result. Errors: VALIDATION (address does not fit the chain, TRADABLE without address), CONFLICT (token belongs to another project), NOT_FOUND, INVALID_STATE.',
    schema: inputs.upsertTokenSchema,
    writes: true,
    run: (input) => upsertToken(ctx, input),
  })

  register(TOOL.saveSource, {
    title: 'Save Moonshot source',
    description:
      'Stores a source that supports a concrete statement or figure about a project. Call it BEFORE saving observations, findings or market figures and use the returned source.id there. Give evidenceExcerpt (exact passage) or dataReference (metric or query). evidenceStatus: VERIFIED only for facts you checked against an independent source; PROJECT_REPORTED for claims by the project; UNVERIFIED for anything else; CONTRADICTED when another source disagrees. OFFICIAL_WEBSITE, DOCUMENTATION, SOCIAL and press releases can only be VERIFIED with confirmedBySourceId of an independent VERIFIED source. Sources are never changed: if the assessment changes, save a new one. Repeating the same call returns the stored source with created false. Errors: VALIDATION, NOT_FOUND, INVALID_STATE.',
    schema: inputs.saveSourceSchema,
    writes: true,
    run: (input) => saveSource(ctx, input),
  })

  register(TOOL.saveObservation, {
    title: 'Save Moonshot observation',
    description:
      'Stores one statement about a project from a discovery or monitoring run: unlocks, holders, on-chain or developer activity, team, investors, catalysts, risks, open questions. In a research run use save_moonshot_research_finding for conclusions and this tool for measured values. classification: FACT needs a VERIFIED source; PROJECT_CLAIM (the project says so), EXTERNAL_OBSERVATION (others say so, not verified) and INTERPRETATION (your conclusion) need any source; HYPOTHESIS and OPEN_QUESTION may have none. Save sources first. The returned observation.id is the evidence for save_moonshot_score. Always adds, never overwrites; repeating returns the stored one. Errors: VALIDATION, NOT_FOUND (source of another project), INVALID_STATE.',
    schema: inputs.saveObservationSchema,
    writes: true,
    run: (input) => saveObservation(ctx, input),
  })

  register(TOOL.saveScore, {
    title: 'Save Moonshot score',
    description:
      'Stores your ratings per dimension; the SERVER calculates the totals with fixed weights. Never calculate or report totals yourself. Rate 0–100. For investment and trading higher is better, for risk higher is riskier. Each rated dimension needs reasoning and evidenceIds (obs_… or fnd_… of this project). Without data use score null or omit the dimension. A total is published only when at least 50% of its weight has data. investment.team counts only with TEAM evidence, investment.adoption only with a usage figure (ADOPTION finding, or ONCHAIN_ACTIVITY or PRODUCT observation with metric). Investment ratings that rest only on social media are lowered to 40. evidenceConfidence falls with every missing rating. Every score is a new record; old scores stay. A project that was DISCOVERED becomes PENDING_REVIEW. Read notes in the result for lowered or missing scores. Errors: VALIDATION (rating without evidence), NOT_FOUND (unknown evidence), INVALID_STATE.',
    schema: inputs.saveScoreSchema,
    writes: true,
    run: (input) => saveScore(ctx, input),
  })

  /* Research */

  register(TOOL.pendingResearch, {
    title: 'List pending research approvals',
    description:
      'Shows where approvals stand. approvedWaitingForAgent: research the user approved in the app and you should start with start_moonshot_research, oldest first. running: already in progress. waitingForUserDecision: projects the user has not decided on; do NOT research them in depth. You cannot approve anything yourself. Read-only.',
    schema: inputs.noInputSchema,
    writes: false,
    run: () => listPendingResearch(ctx),
  })

  register(TOOL.startResearch, {
    title: 'Start approved Moonshot research',
    description:
      'Starts the due diligence the user approved for a project. Take projectId from approvedWaitingForAgent of list_pending_research_approvals. Without an approval it fails with FORBIDDEN; then stop, because only the user can approve, in the app. If the research is already running, started is false: continue only if you started it in this conversation. Returns runId (needed for all research writes), requiredCategories, a possible question from the user in run.focus, and nextSteps.',
    schema: inputs.projectIdSchema,
    writes: true,
    run: (input) => startResearch(ctx, input),
  })

  register(TOOL.getResearch, {
    title: 'Get Moonshot research',
    description:
      'Returns one research run with its findings, sources, reports, scores and proposals. Use it to check which categories are still missing. Read-only. Error: NOT_FOUND.',
    schema: inputs.runIdSchema,
    writes: false,
    run: ({ runId }) => getResearch(ctx, runId),
  })

  register(TOOL.saveFinding, {
    title: 'Save Moonshot research finding',
    description:
      'Stores one finding of a RUNNING research run. The project comes from the run. Save sources first. One statement per finding. FACT needs a VERIFIED source; PROJECT_CLAIM (the project says so), EXTERNAL_OBSERVATION (others say so, not verified) and INTERPRETATION (your conclusion) need any source; HYPOTHESIS may have none. Record negative findings as carefully as positive ones. If a category cannot be answered, do not invent a finding; name the gap in missingInformation when completing. Always adds, never overwrites; repeating returns the stored finding. Errors: VALIDATION, NOT_FOUND, INVALID_STATE (run finished, or stopped because the user rejected the project).',
    schema: inputs.saveFindingSchema,
    writes: true,
    run: (input) => saveFinding(ctx, input),
  })

  register(TOOL.saveReport, {
    title: 'Save Moonshot research report',
    description:
      'Stores investment thesis, risks, verdicts and outcome of a RUNNING research run. Call it after findings and score. Judge the verdicts separately: a good project is not automatically a good token, entry price or trade. outcome: PROPOSE_INVESTMENT, WATCH, UNSUITABLE or RISK_ALERT; no outcome is preferred. Calling it again adds a new version and keeps the old ones. Errors: INVALID_STATE (no findings, run finished), NOT_FOUND.',
    schema: inputs.saveReportSchema,
    writes: true,
    run: (input) => saveResearchReport(ctx, input),
  })

  register(TOOL.completeResearch, {
    title: 'Complete Moonshot research',
    description:
      'Ends a research run. Needs a saved report. The server sets COMPLETED, or PARTIAL when a required category has no finding, a source failed or errors is not empty. The project status follows the report: PROPOSE_INVESTMENT → HIGH_PRIORITY, WATCH → WATCHLIST, RISK_ALERT → RISK_ALERT, UNSUITABLE → PENDING_REVIEW, where the user decides about rejecting it. Repeating returns the stored run. Errors: INVALID_STATE (no report, run failed), NOT_FOUND.',
    schema: inputs.completeResearchSchema,
    writes: true,
    run: (input) => completeResearch(ctx, input),
  })

  register(TOOL.failResearch, {
    title: 'Fail Moonshot research',
    description:
      'Ends a research run that cannot be finished. Saved findings are kept. With retryable true a new attempt is queued under the same approval, at most 3 attempts in total; retryRunId is null when none is left, and the project goes back to the user for review. Errors: NOT_FOUND, INVALID_STATE (run already finished).',
    schema: inputs.failResearchSchema,
    writes: true,
    run: (input) => failResearch(ctx, input),
  })

  register(TOOL.researchHistory, {
    title: 'Get research history of a project',
    description:
      'Returns all research runs, reports and user decisions of a project, newest first. Call it before new research, to see what changed and what the user asked. Read-only. Error: NOT_FOUND.',
    schema: inputs.projectIdSchema,
    writes: false,
    run: ({ projectId }) => getResearchHistory(ctx, projectId),
  })

  /* Sorting out candidates */

  register(TOOL.rejectProject, {
    title: 'Reject a new Moonshot candidate',
    description:
      'Sorts out a weak or fraudulent NEW candidate during a discovery run, with a reason the user can check later. The project stays stored. It fails with FORBIDDEN for projects that the user decided on, watches or approved for research. Repeating returns the stored project. Errors: FORBIDDEN, NOT_FOUND, INVALID_STATE.',
    schema: inputs.agentRejectSchema,
    writes: true,
    run: async (input) => ({ project: await rejectProjectAsAgent(ctx, input) }),
  })

  register(TOOL.addToWatchlist, {
    title: 'Add Moonshot project to watchlist',
    description:
      'Puts a project on the watchlist, recorded as your suggestion. Use it for projects worth following that are not ready for research. It does not approve anything. Repeating changes nothing. Errors: FORBIDDEN (rejected project), NOT_FOUND.',
    schema: inputs.agentWatchlistSchema,
    writes: true,
    run: async (input) => ({ project: await setWatchlistAsAgent(ctx, input, true) }),
  })

  register(TOOL.removeFromWatchlist, {
    title: 'Remove Moonshot project from watchlist',
    description:
      'Removes a project that YOU added to the watchlist. Projects the user added can only be removed by the user (FORBIDDEN). Repeating changes nothing. Errors: FORBIDDEN, NOT_FOUND.',
    schema: inputs.agentWatchlistSchema,
    writes: true,
    run: async (input) => ({ project: await setWatchlistAsAgent(ctx, input, false) }),
  })

  /* Investment proposals */

  register(TOOL.createProposal, {
    title: 'Create investment proposal',
    description:
      'Creates a proposal that the USER approves or rejects in the app. You cannot approve it, and nothing is bought. Needs a research run whose latest report has the outcome PROPOSE_INVESTMENT, a score saved in that run, and a stored token with a contract. The server adds liquidity check, trading readiness, scores, version and expiry date. A stored proposal cannot be edited: calling again with other values creates a new version and withdraws the pending one. Repeating the same call returns the stored proposal. Errors: INVALID_STATE, NOT_FOUND.',
    schema: inputs.createProposalSchema,
    writes: true,
    run: (input) => createProposal(ctx, input),
  })

  register(TOOL.getProposal, {
    title: 'Get investment proposal',
    description:
      'Returns one proposal with status and the reason of the user decision. Read-only. Error: NOT_FOUND.',
    schema: inputs.proposalIdSchema,
    writes: false,
    run: async ({ proposalId }) => ({ proposal: await getProposal(ctx, proposalId) }),
  })

  register(TOOL.listProposals, {
    title: 'List investment proposals',
    description:
      'Lists proposals, newest first, optionally of one project or only pending ones. Check it before creating a proposal. Read-only.',
    schema: inputs.listProposalsSchema,
    writes: false,
    run: (input) => listProposals(ctx, input),
  })

  /* Agents */

  register(TOOL.listAgents, {
    title: 'List Moonshot agents',
    description:
      'Lists the logical agent roles with purpose, enabled flag and last run. The roles are tasks for you, not programs on this server. The execution agent is disabled. Read-only.',
    schema: inputs.noInputSchema,
    writes: false,
    run: () => listAgents(ctx),
  })

  register(TOOL.getAgentRun, {
    title: 'Get Moonshot agent run',
    description:
      'Returns status, task, result and errors of any run id (disc_…, res_… or agt_…). Read-only. Error: NOT_FOUND.',
    schema: inputs.runIdSchema,
    writes: false,
    run: async ({ runId }) => ({ run: await getAgentRun(ctx, runId) }),
  })

  register(TOOL.startAgentRun, {
    title: 'Start Moonshot agent run',
    description:
      'Records that you begin a task in one agent role, so the user can follow it. It does not start a program: you do the work. technology, onchain, market and investment need parentRunId of a RUNNING research run, and their data is saved under that research runId. monitoring needs no parent and may save observations, sources and scores under its own agt_ id. For discovery and research use their own start tools. execution is disabled. An active run of the same role and project is returned with created false. Always end it with complete_moonshot_agent_run or fail_moonshot_agent_run. Errors: FORBIDDEN, VALIDATION, NOT_FOUND, INVALID_STATE.',
    schema: inputs.startAgentRunSchema,
    writes: true,
    run: (input) => startAgentRun(ctx, input),
  })

  register(TOOL.completeAgentRun, {
    title: 'Complete Moonshot agent run',
    description:
      'Ends an agt_ run with a short result. The status is COMPLETED, or PARTIAL when errors is not empty. Errors: NOT_FOUND, INVALID_STATE (already ended differently).',
    schema: inputs.completeAgentRunSchema,
    writes: true,
    run: async (input) => ({ run: await completeAgentRun(ctx, input) }),
  })

  register(TOOL.failAgentRun, {
    title: 'Fail Moonshot agent run',
    description:
      'Ends an agt_ run that could not be finished and stores the error for the user. Errors: NOT_FOUND, INVALID_STATE (already ended differently).',
    schema: inputs.failRunSchema,
    writes: true,
    run: async (input) => ({ run: await failAgentRun(ctx, input) }),
  })

  register(TOOL.agentHistory, {
    title: 'Get Moonshot agent run history',
    description:
      'Lists runs of all agents or of one agent, newest first, with results and errors. Read-only.',
    schema: inputs.agentHistorySchema,
    writes: false,
    run: (input) => getAgentRunHistory(ctx, input),
  })
}
