import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import type { z } from 'zod'

import { markCoin, refreshAllCoins, refreshCoin, saveNote } from './domain/moonshot/coins'
import { requireAdmin, type MoonshotContext } from './domain/moonshot/context'
import { createMoonshotContext } from './domain/moonshot/createMoonshotContext'
import { MoonshotError, type MoonshotErrorCode } from './domain/moonshot/errors'
import { coinIdSchema, markCoinSchema, saveNoteSchema } from './domain/moonshot/inputs'

const options = { region: 'europe-west8', timeoutSeconds: 60, memory: '256MiB' } as const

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
    const ctx = createMoonshotContext()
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

export const refreshMoonshotCoin = onCall(options, (request) =>
  handleChange(request, coinIdSchema, (ctx, { coinId }) => refreshCoin(ctx, coinId)),
)

/** Keeps the figures in the list current, independent of Grok. */
export const refreshMoonshotFigures = onSchedule(
  { region: 'europe-west8', schedule: 'every 6 hours', timeoutSeconds: 540, memory: '256MiB' },
  async () => {
    const { refreshed, failed } = await refreshAllCoins(createMoonshotContext())
    console.log(`[moonshot] refreshed ${refreshed} coins, ${failed} failed`)
  },
)
