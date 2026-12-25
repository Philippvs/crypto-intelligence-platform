import { defineSecret } from 'firebase-functions/params'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import type { z } from 'zod'

import type { MoonshotContext } from './domain/moonshot/context'
import { createMoonshotContext } from './domain/moonshot/createMoonshotContext'
import {
  approveProjectForResearch,
  decideProposal,
  rejectProjectAsUser,
  requestFurtherResearch,
  setWatchlistAsUser,
} from './domain/moonshot/decisions'
import { createGrokWebhookDispatcher } from './domain/moonshot/dispatch'
import { MoonshotError, type MoonshotErrorCode } from './domain/moonshot/errors'
import {
  approveResearchSchema,
  decideProposalSchema,
  furtherResearchSchema,
  userRejectSchema,
  userWatchlistSchema,
} from './domain/moonshot/inputs'

/** Webhook trigger of the Grok research routine. Set both to "none" to use polling only. */
export const grokWebhookUrl = defineSecret('GROK_RESEARCH_WEBHOOK_URL')
export const grokWebhookKey = defineSecret('GROK_RESEARCH_WEBHOOK_KEY')

const options = { region: 'europe-west8', timeoutSeconds: 60, memory: '256MiB' } as const
const dispatchOptions = { ...options, secrets: [grokWebhookUrl, grokWebhookKey] }

const HTTPS_CODES = {
  VALIDATION: 'invalid-argument',
  NOT_FOUND: 'not-found',
  CONFLICT: 'aborted',
  INVALID_STATE: 'failed-precondition',
  FORBIDDEN: 'permission-denied',
} as const satisfies Record<MoonshotErrorCode, string>

/** Decisions of a signed-in user. The domain checks the role before it does anything. */
async function handleDecision<Schema extends z.ZodObject, Result>(
  request: CallableRequest<unknown>,
  schema: Schema,
  decide: (ctx: MoonshotContext, userId: string, input: z.output<Schema>) => Promise<Result>,
): Promise<Result> {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in required.')
  const parsed = schema.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError(
      'invalid-argument',
      parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
    )
  }
  try {
    return await decide(createMoonshotContext(), request.auth.uid, parsed.data)
  } catch (error) {
    if (error instanceof MoonshotError) {
      throw new HttpsError(HTTPS_CODES[error.code], error.message)
    }
    console.error('[moonshot] decision failed', error instanceof Error ? error.message : 'unknown')
    throw new HttpsError('internal', 'The decision was not saved. Try again.')
  }
}

export const createDispatcher = () =>
  createGrokWebhookDispatcher({ url: grokWebhookUrl.value(), key: grokWebhookKey.value() })

/** Approval 1: allows exactly one research order for a project. */
export const approveMoonshotProject = onCall(dispatchOptions, (request) =>
  handleDecision(request, approveResearchSchema, (ctx, userId, input) =>
    approveProjectForResearch(ctx, createDispatcher(), userId, input),
  ),
)

/** Asks a question about a project or a proposal; a pending proposal is withdrawn. */
export const requestMoonshotResearch = onCall(dispatchOptions, (request) =>
  handleDecision(request, furtherResearchSchema, (ctx, userId, input) =>
    requestFurtherResearch(ctx, createDispatcher(), userId, input),
  ),
)

export const rejectMoonshotProject = onCall(options, (request) =>
  handleDecision(request, userRejectSchema, async (ctx, userId, input) => ({
    project: await rejectProjectAsUser(ctx, userId, input),
  })),
)

export const setMoonshotWatchlist = onCall(options, (request) =>
  handleDecision(request, userWatchlistSchema, async (ctx, userId, input) => ({
    project: await setWatchlistAsUser(ctx, userId, input),
  })),
)

/** Approval 2: covers one proposal version with one content hash. Executes nothing. */
export const decideMoonshotProposal = onCall(options, (request) =>
  handleDecision(request, decideProposalSchema, async (ctx, userId, input) => ({
    proposal: await decideProposal(ctx, userId, input),
  })),
)
