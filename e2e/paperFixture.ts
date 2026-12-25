import type { APIRequestContext } from '@playwright/test'

import { EMULATOR_PORTS, PROJECT_ID } from '../scripts/emulator-ports.mjs'
import type { Json } from './firestoreFields'
import { demoAccount } from './helpers'

const CREATED = '2026-11-01T00:00:00.000Z'

export type PaperBracketSeed = {
  id: string
  setupId: string
  asset: string
  symbol: string
  entryLow: string
  entryHigh: string
}

/** A trade placed from a setup, with one of two buys filled. */
export function paperBracket(seed: PaperBracketSeed): {
  path: string
  data: { [key: string]: Json }
} {
  return {
    path: `paperBrackets/${seed.id}`,
    data: {
      ...seed,
      exchangeId: 'seed-exchange-paper',
      setupRevision: 1,
      status: 'OPEN',
      quoteCurrency: 'USDT',
      quoteAmount: '1000',
      ladderCount: 2,
      plannedTotalBase: '2',
      filledBase: '1',
      exitedBase: '0',
      processedFilledBase: '1',
      processedEntryFillIds: [],
      processedExitFillIds: [],
      protectedBase: '1',
      unprotectedBase: '0',
      protectionStatus: 'PROTECTED',
      protectionFailureReason: null,
      protectionFailureHistory: [],
      entryOrderIds: ['e2e-filled', 'e2e-buy'],
      stop: {
        triggerPx: '40000',
        rule: 'from_setup',
        plannedQty: '2',
        activatedQty: '1',
        filledQty: '0',
        workingOrderId: 'e2e-stop',
      },
      takeProfits: [],
      createdAt: CREATED,
      updatedAt: CREATED,
    },
  }
}

/** Firestore REST address of the demo user's own documents. */
export async function userDocumentsUrl(request: APIRequestContext): Promise<string> {
  const response = await request.post(
    `http://127.0.0.1:${EMULATOR_PORTS.auth}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`,
    { data: { ...demoAccount, returnSecureToken: true } },
  )
  const { localId } = (await response.json()) as { localId: string }
  return `http://127.0.0.1:${EMULATOR_PORTS.firestore}/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${localId}`
}
