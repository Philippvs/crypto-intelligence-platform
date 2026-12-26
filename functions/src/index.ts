import { initializeApp } from 'firebase-admin/app'
import { defineSecret } from 'firebase-functions/params'
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https'

import { createMarketStack } from './domain/market/createMarketStack'
import {
  createPaperCloseStack,
  createPaperRefreshStack,
  createPaperTradingStack,
} from './domain/paperTrading/createPaperTradingStack'
import { createMcpServerDeps } from './mcp/createServices'
import { handleMcpHttpRequest } from './mcp/handler'

initializeApp()

export {
  answerChatGptConnection,
  chatgpt,
  disconnectChatGpt,
  getChatGptConnection,
} from './chatgpt/functions'
export {
  markMoonshotCoin,
  refreshMoonshotCoin,
  refreshMoonshotFigures,
  saveMoonshotNote,
} from './moonshotFunctions'

const mcpBearerToken = defineSecret('MCP_BEARER_TOKEN')
const youtubeApiKey = defineSecret('YOUTUBE_API_KEY')
const coinMarketCapApiKey = defineSecret('COINMARKETCAP_API_KEY')
/** Holds "none" while there is no key; deploying needs the secret to exist. */
const githubToken = defineSecret('GITHUB_TOKEN')
const telegramApiId = defineSecret('TELEGRAM_API_ID')
const telegramApiHash = defineSecret('TELEGRAM_API_HASH')
const telegramSession = defineSecret('TELEGRAM_SESSION')

/**
 * Minimal callable example. Replace with real domain callables.
 * Always re-check authorization inside functions — Admin SDK bypasses security rules.
 */
export const ping = onCall({ region: 'europe-west8' }, (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required.')
  }

  return {
    ok: true as const,
    uid: request.auth.uid,
    at: new Date().toISOString(),
  }
})

/**
 * Authenticated SPA helper: live spot + zone comparison for an asset.
 */
export const getMarketOverview = onCall(
  { region: 'europe-west8', timeoutSeconds: 60, memory: '256MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.')
    }

    const asset =
      typeof request.data?.asset === 'string' ? request.data.asset.trim().toUpperCase() : ''
    if (asset.length === 0) {
      throw new HttpsError('invalid-argument', 'asset is required')
    }

    const analysisId =
      typeof request.data?.analysisId === 'string' && request.data.analysisId.length > 0
        ? request.data.analysisId
        : undefined
    const interval = typeof request.data?.interval === 'string' ? request.data.interval : undefined
    const range = typeof request.data?.range === 'string' ? request.data.range : undefined

    try {
      const market = createMarketStack()
      return await market.compareZonesToMarket({
        asset,
        analysisId,
        persist: false,
        interval,
        range,
      })
    } catch (error) {
      throw new HttpsError(
        'failed-precondition',
        error instanceof Error ? error.message : 'Market overview failed',
      )
    }
  },
)

/**
 * Authenticated SPA helper: live spot only (shared market domain).
 */
export const getSpotPrice = onCall(
  { region: 'europe-west8', timeoutSeconds: 30, memory: '256MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.')
    }

    const asset =
      typeof request.data?.asset === 'string' ? request.data.asset.trim().toUpperCase() : ''
    if (asset.length === 0) {
      throw new HttpsError('invalid-argument', 'asset is required')
    }
    const quote =
      request.data?.quote === 'USD' || request.data?.quote === 'USDT' ? request.data.quote : 'USDT'

    try {
      const market = createMarketStack()
      return await market.getSpotPrice({ asset, quote, persist: false })
    } catch (error) {
      throw new HttpsError(
        'failed-precondition',
        error instanceof Error ? error.message : 'Spot price fetch failed',
      )
    }
  },
)

/**
 * Idempotent Paper Trading account bootstrap (10,000 USDT, empty positions).
 */
export const ensurePaperAccount = onCall(
  { region: 'europe-west8', timeoutSeconds: 30, memory: '256MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.')
    }
    try {
      return await createPaperTradingStack().ensureAccount(request.auth.uid)
    } catch (error) {
      throw new HttpsError(
        'failed-precondition',
        error instanceof Error ? error.message : 'ensurePaperAccount failed',
      )
    }
  },
)

/**
 * Create a paper LIMIT BUY/SELL order with cash or quantity reservation.
 */
export const createPaperOrder = onCall(
  { region: 'europe-west8', timeoutSeconds: 30, memory: '256MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.')
    }
    try {
      const order = await createPaperTradingStack().createOrder(request.auth.uid, request.data)
      return { order }
    } catch (error) {
      throw new HttpsError(
        'failed-precondition',
        error instanceof Error ? error.message : 'createPaperOrder failed',
      )
    }
  },
)

/**
 * Place a full spot bracket (entry ladder + conditional stop/take-profits) on Paper.
 */
export const placePaperBracket = onCall(
  { region: 'europe-west8', timeoutSeconds: 30, memory: '256MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.')
    }
    try {
      const bracket = await createPaperTradingStack().placeBracket(request.auth.uid, request.data)
      return { bracket }
    } catch (error) {
      throw new HttpsError(
        'failed-precondition',
        error instanceof Error ? error.message : 'placePaperBracket failed',
      )
    }
  },
)

/**
 * Cancel an OPEN paper order and release reservations.
 */
export const cancelPaperOrder = onCall(
  { region: 'europe-west8', timeoutSeconds: 30, memory: '256MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.')
    }
    const orderId = typeof request.data?.orderId === 'string' ? request.data.orderId.trim() : ''
    if (orderId.length === 0) {
      throw new HttpsError('invalid-argument', 'orderId is required')
    }
    try {
      const order = await createPaperTradingStack().cancelOrder(request.auth.uid, orderId)
      return { order }
    } catch (error) {
      throw new HttpsError(
        'failed-precondition',
        error instanceof Error ? error.message : 'cancelPaperOrder failed',
      )
    }
  },
)

/**
 * Sell a whole paper position at the current price and end the trades behind it.
 * Catches up on price history first, so it needs the same time limit as a refresh.
 */
export const closePaperPosition = onCall(
  { region: 'europe-west8', timeoutSeconds: 300, memory: '512MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.')
    }
    try {
      return await createPaperCloseStack().close(request.auth.uid, request.data ?? {})
    } catch (error) {
      throw new HttpsError(
        'failed-precondition',
        error instanceof Error ? error.message : 'closePaperPosition failed',
      )
    }
  },
)

/**
 * Update paper fee rate and allowed pairs (currency remains fixed).
 */
export const updatePaperSettings = onCall(
  { region: 'europe-west8', timeoutSeconds: 30, memory: '256MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.')
    }
    try {
      const account = await createPaperTradingStack().updateSettings(
        request.auth.uid,
        request.data ?? {},
      )
      return { account }
    } catch (error) {
      throw new HttpsError(
        'failed-precondition',
        error instanceof Error ? error.message : 'updatePaperSettings failed',
      )
    }
  },
)

/**
 * Manual paper trading refresh: sync candles, execute fills, snapshot on full success.
 */
export const refreshPaperTrading = onCall(
  { region: 'europe-west8', timeoutSeconds: 300, memory: '512MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.')
    }
    try {
      return await createPaperRefreshStack().refresh(request.auth.uid)
    } catch (error) {
      throw new HttpsError(
        'failed-precondition',
        error instanceof Error ? error.message : 'refreshPaperTrading failed',
      )
    }
  },
)

/**
 * Crypto Intelligence MCP (Phase 1).
 * Stateless Streamable HTTP. Authenticate with Authorization: Bearer <MCP_BEARER_TOKEN>.
 */
export const mcp = onRequest(
  {
    region: 'europe-west8',
    secrets: [
      mcpBearerToken,
      youtubeApiKey,
      coinMarketCapApiKey,
      githubToken,
      telegramApiId,
      telegramApiHash,
      telegramSession,
    ],
    cors: true,
    invoker: 'public',
    timeoutSeconds: 120,
    memory: '512MiB',
  },
  async (request, response) => {
    const apiIdRaw = telegramApiId.value()
    await handleMcpHttpRequest(request, response, {
      expectedBearerToken: mcpBearerToken.value(),
      deps: createMcpServerDeps(
        {
          youtube: youtubeApiKey.value(),
          coinMarketCap: coinMarketCapApiKey.value(),
          github: githubToken.value(),
        },
        {
          apiId: Number(apiIdRaw),
          apiHash: telegramApiHash.value(),
          session: telegramSession.value(),
        },
      ),
    })
  },
)
