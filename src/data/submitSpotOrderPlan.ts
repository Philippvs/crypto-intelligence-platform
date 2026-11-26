import type { SpotOrderPlanOk } from './buildSpotOrderPlan'
import type { ExchangeDocument } from './exchangeSchemas'
import {
  ensurePaperAccount,
  placePaperBracket,
  type PlacePaperBracketInput,
} from './paperTradingApi'

export type SubmitSpotOrderPlanSetup = {
  id: string
  revision: number
  asset: string
  direction: 'long' | 'short'
}

export type SubmitSpotOrderPlanInput = {
  userId: string
  exchange: ExchangeDocument
  setup: SubmitSpotOrderPlanSetup
  plan: SpotOrderPlanOk
}

export type SubmitSpotOrderPlanAccepted = {
  status: 'accepted'
  bracketId: string
}

export type SubmitSpotOrderPlanUnsupported = {
  status: 'unsupported'
  reason: 'okx_preview_only'
}

export type SubmitSpotOrderPlanResult =
  | SubmitSpotOrderPlanAccepted
  | SubmitSpotOrderPlanUnsupported

export type SubmitSpotOrderPlanDeps = {
  ensurePaperAccount: typeof ensurePaperAccount
  placePaperBracket: (input: PlacePaperBracketInput) => Promise<{ id: string }>
}

const defaultDeps: SubmitSpotOrderPlanDeps = {
  ensurePaperAccount,
  placePaperBracket,
}

export async function submitSpotOrderPlan(
  input: SubmitSpotOrderPlanInput,
  deps: SubmitSpotOrderPlanDeps = defaultDeps,
): Promise<SubmitSpotOrderPlanResult> {
  void input.userId

  if (input.exchange.venue === 'okx') {
    return { status: 'unsupported', reason: 'okx_preview_only' }
  }

  if (input.exchange.venue !== 'paper') {
    return { status: 'unsupported', reason: 'okx_preview_only' }
  }

  if (input.setup.direction !== 'long') {
    throw new Error('short_not_supported')
  }

  await deps.ensurePaperAccount()

  const bracket = await deps.placePaperBracket({
    exchangeId: input.exchange.id,
    setupId: input.setup.id,
    setupRevision: input.setup.revision,
    asset: input.setup.asset,
    quoteCurrency: input.exchange.quoteCurrency,
    direction: 'long',
    plan: input.plan,
  })

  return { status: 'accepted', bracketId: bracket.id }
}