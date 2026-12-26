import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import type { z } from 'zod'

import { markCoin, refreshAllCoins, refreshCoin, saveNote } from './domain/moonshot/coins'
import { requireAdmin, type MoonshotContext } from './domain/moonshot/context'
import { createMoonshotContext } from './domain/moonshot/createMoonshotContext'
import { MoonshotError, type MoonshotErrorCode } from './domain/moonshot/errors'
import { coinIdSchema, markCoinSchema, saveNoteSchema } from './domain/moonshot/inputs'
import { trackOutcomes } from './domain/moonshot/outcomes'
import { FIGURE_MEMORY, figureKeys, figureSecrets } from './secrets'

const options = {
  region: 'europe-west8',
  timeoutSeconds: 60,
  memory: '256MiB' as const,
  secrets: figureSecrets,
}
/** GeckoTerminal allows about 10 calls per minute. Enough time for more than 200 coins. */
const REFRESH_PAUSE_MS = 7_000
/** DEX Screener allows 300 calls per minute. */
const PRICE_PAUSE_MS = 300

const HTTPS_CODES = {
  VALIDATION: 'invalid-argument',
  NOT_FOUND: 'not-found',
  CONFLICT: 'aborted',
  FORBIDDEN: 'permission-denied',
} as const satisfies Record<MoonshotErrorCode, string>

/** Changes by a signed-in user. The app loads the coin again afterwards. */
async function handleChange<Schema extends z.ZodObject>(
  request: CallableRequest<unknown>,
  schema: Schema,
  change: (ctx: MoonshotContext, input: z.output<Schema>) => Promise<unknown>,
): Promise<{ ok: true }> {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in required.')
  const parsed = schema.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError(
      'invalid-argument',
      parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
    )
  }
  try {
    const ctx = createMoonshotContext(figureKeys())
    await requireAdmin(ctx, request.auth.uid)
    await change(ctx, parsed.data)
    return { ok: true }
  } catch (error) {
    if (error instanceof MoonshotError) {
      throw new HttpsError(HTTPS_CODES[error.code], error.message)
    }
    console.error('[moonshot] change failed', error instanceof Error ? error.message : 'unknown')
    throw new HttpsError('internal', 'Nothing was saved. Try again.')
  }
}

export const markMoonshotCoin = onCall(options, (request) =>
  handleChange(request, markCoinSchema, markCoin),
)

export const saveMoonshotNote = onCall(options, (request) =>
  handleChange(request, saveNoteSchema, (ctx, input) => saveNote(ctx, 'app', input)),
)

export const refreshMoonshotCoin = onCall({ ...options, memory: FIGURE_MEMORY }, (request) =>
  handleChange(request, coinIdSchema, (ctx, { coinId }) => refreshCoin(ctx, coinId)),
)

/** Keeps the figures in the list current, independent of Grok. */
export const refreshMoonshotFigures = onSchedule(
  { ...options, memory: FIGURE_MEMORY, schedule: 'every 6 hours', timeoutSeconds: 1800 },
  async () => {
    const { refreshed, failed } = await refreshAllCoins(
      createMoonshotContext(figureKeys()),
      REFRESH_PAUSE_MS,
    )
    console.log(`[moonshot] refreshed ${refreshed} coins, ${failed} failed`)
  },
)

/** Once a day after both searches. Runs on its own, so it can never disturb the refresh. */
export const trackMoonshotOutcomes = onSchedule(
  {
    region: options.region,
    memory: options.memory,
    schedule: 'every day 12:00',
    timeZone: 'Europe/Berlin',
    timeoutSeconds: 1800,
  },
  async () => {
    const { started, checked } = await trackOutcomes(createMoonshotContext(), PRICE_PAUSE_MS)
    console.log(`[moonshot] outcomes: ${started} started, ${checked} checked`)
  },
)
