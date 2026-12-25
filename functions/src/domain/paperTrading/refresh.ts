import { UnsupportedMarketError } from '../market/marketErrors'
import { processCandlesForSymbol } from './execution'
import type { MarketDataProvider } from './marketData'
import { CANDLE_MS, normalizeCandles, type DecimalOHLCVCandle } from './marketData'
import { moneyIsPositive } from './money'
import { buildSnapshot, computeStats, updatePositionMark } from './performance'
import type { PortfolioState } from './portfolio'
import type { PaperTradingRepository } from './repository'
import {
  isRefreshLockActive,
  PAPER_TIMEFRAME,
  type PaperAccount,
  type PaperMarketSync,
  type PaperOrder,
  type PaperPosition,
  type PaperPositionCycle,
  type PaperRefreshLock,
} from './schema'

const LOCK_TTL_MS = 5 * 60 * 1000
/** Stop fetching candles well before the lock and the 300 s function timeout expire. */
const CANDLE_BUDGET_MS = 200 * 1000
const CANDLE_PAGE_SIZE = 1000
/** Newest closed candle older than this means the exchange has no recent data. */
const STALE_MARKET_DATA_MS = 60 * 60 * 1000
const CANDLE_BATCH_SIZE = 50

export type PaperTradingRefreshResult = {
  success: boolean
  refreshId: string
  startedAt: string
  completedAt: string
  processedCandles: number
  processedPairs: string[]
  executedOrders: number
  updatedPositions: number
  portfolioValue: string
  totalPnl: string
  snapshotId: string | null
  warnings: string[]
  errors: string[]
}

export type PaperRefreshService = {
  refresh: (userId: string) => Promise<PaperTradingRefreshResult>
}

export function createPaperRefreshService(deps: {
  repository: PaperTradingRepository
  marketData: MarketDataProvider
  now?: () => Date
  createRefreshId?: () => string
  createCycleId?: () => string
}): PaperRefreshService {
  const now = deps.now ?? (() => new Date())
  const createRefreshId = deps.createRefreshId ?? (() => crypto.randomUUID())
  const createCycleId = deps.createCycleId ?? (() => crypto.randomUUID())

  return {
    async refresh(userId) {
      const started = now()
      const startedAt = started.toISOString()
      const refreshId = createRefreshId()
      const warnings: string[] = []
      const errors: string[] = []
      let processedCandles = 0
      const processedPairs: string[] = []
      let executedOrders = 0
      let updatedPositions = 0
      let snapshotId: string | null = null
      let portfolioValue = '0'
      let totalPnl = '0'
      let success = false

      const locked = await acquireLock(deps.repository, userId, refreshId, started)
      if (!locked.ok) {
        return failureResult({
          refreshId,
          startedAt,
          completedAt: now().toISOString(),
          errors: [locked.error],
        })
      }

      try {
        const openOrders = await deps.repository.listOpenOrders(userId)
        const positions = await deps.repository.listPositions(userId)
        const symbols = relevantSymbols(openOrders, positions)

        const ordersList = await deps.repository.listOrders(userId)
        const bracketList = await deps.repository.listBrackets(userId)
        const closedCycles = await deps.repository.listClosedCycles(userId)
        const openCycles = await deps.repository.listOpenCycles(userId)
        const existingFills = await deps.repository.listFills(userId, 5000)
        const existingFillIds = new Set(existingFills.map((fill) => fill.id))

        const state: PortfolioState = {
          account: locked.account,
          positions: new Map(positions.map((position) => [position.symbol, position])),
          orders: new Map(ordersList.map((order) => [order.id, order])),
          cycles: new Map([...closedCycles, ...openCycles].map((cycle) => [cycle.id, cycle])),
          brackets: new Map(
            bracketList.filter((bracket) => bracket.status === 'OPEN').map((b) => [b.id, b]),
          ),
        }

        for (const symbol of symbols) {
          const sync = await deps.repository.getMarketSync(userId, symbol)
          let cursor = candleStartCursor(state, symbol, sync?.lastProcessedCandleAt ?? null)
          let caughtUp = cursor === null

          while (cursor !== null && !caughtUp) {
            if (now().getTime() - started.getTime() > CANDLE_BUDGET_MS) {
              errors.push(
                `${symbol}: history only processed up to ${new Date(cursor).toISOString()}. Refresh again to continue.`,
              )
              break
            }

            let raw: DecimalOHLCVCandle[]
            try {
              raw = await deps.marketData.fetchOHLCV({
                symbol,
                timeframe: PAPER_TIMEFRAME,
                since: cursor,
                limit: CANDLE_PAGE_SIZE,
              })
            } catch (error) {
              if (error instanceof UnsupportedMarketError) {
                // Permanent, so it must not keep every future refresh incomplete.
                warnings.push(`${error.message}. Its orders cannot fill.`)
                break
              }
              errors.push(`${symbol}: ${error instanceof Error ? error.message : String(error)}`)
              break
            }

            const candles = normalizeCandles(raw, {
              sinceProcessedOpenTime: cursor,
              nowMs: started.getTime(),
            })
            if (candles.length === 0) {
              if (started.getTime() - cursor > STALE_MARKET_DATA_MS) {
                warnings.push(
                  `${symbol}: no market data available after ${new Date(cursor).toISOString()}`,
                )
              }
              caughtUp = true
              break
            }

            // A failed commit must abort the refresh: `state` is then ahead of the stored ledger.
            for (let i = 0; i < candles.length; i += CANDLE_BATCH_SIZE) {
              const batch = candles.slice(i, i + CANDLE_BATCH_SIZE)
              const result = processCandlesForSymbol({
                symbol,
                candles: batch,
                state,
                existingFillIds,
                refreshId,
                nowIso: now().toISOString(),
                createCycleId,
              })
              executedOrders += result.fills.length
              processedCandles += batch.length
              if (result.processedCandleOpenTimes.length > 0) {
                cursor = result.processedCandleOpenTimes[result.processedCandleOpenTimes.length - 1]
              }

              const syncDoc: PaperMarketSync = {
                symbol,
                timeframe: PAPER_TIMEFRAME,
                lastProcessedCandleAt: cursor,
                lastSuccessfulSyncAt: now().toISOString(),
              }

              const changedOrders = result.fills
                .map((fill) => state.orders.get(fill.orderId))
                .filter((order): order is PaperOrder => Boolean(order))
              const changedPositions: PaperPosition[] = []
              const pos = state.positions.get(symbol)
              if (pos) changedPositions.push(pos)

              const changedCycles: PaperPositionCycle[] = [...state.cycles.values()].filter(
                (cycle) => cycle.symbol === symbol,
              )

              const ordersToPersist =
                result.fills.length > 0 || result.changedBrackets.length > 0
                  ? [...state.orders.values()].filter((order) => order.symbol === symbol)
                  : changedOrders
              const bracketsToPersist =
                result.changedBrackets.length > 0 ? result.changedBrackets : undefined

              await deps.repository.commitFillBatch({
                userId,
                account: state.account,
                fills: result.fills,
                orders: ordersToPersist,
                positions: changedPositions,
                cycles: changedCycles,
                syncs: [syncDoc],
                brackets: bracketsToPersist,
              })
            }

            const nextCandleClosesAt: number = cursor + 2 * CANDLE_MS
            caughtUp = nextCandleClosesAt > started.getTime()
          }

          if (caughtUp) processedPairs.push(symbol)
        }

        // Mark-to-market after processing
        const priceSymbols = [...new Set([...processedPairs, ...positions.map((p) => p.symbol)])]
        if (priceSymbols.length > 0) {
          try {
            const prices = await deps.marketData.fetchLatestPrices(priceSymbols)
            const bySymbol = new Map(prices.map((price) => [price.symbol, price.price]))
            const nowIso = now().toISOString()
            for (const symbol of priceSymbols) {
              const position = state.positions.get(symbol)
              if (!position || !moneyIsPositive(position.quantity)) continue
              const price = bySymbol.get(symbol) ?? null
              if (price === null) {
                warnings.push(`Missing market price for ${symbol}; retaining last known price`)
              }
              const marked = updatePositionMark(position, price, nowIso, state.account.feeRate)
              state.positions.set(symbol, marked)
              await deps.repository.savePosition(userId, marked)
              updatedPositions += 1
              if (marked.valuationStale) {
                warnings.push(`Stale valuation for ${symbol}`)
              }
            }
          } catch (error) {
            warnings.push(
              error instanceof Error
                ? `Price update failed: ${error.message}`
                : 'Price update failed',
            )
          }
        }

        const fullySuccessful = errors.length === 0
        const stats = computeStats({
          account: state.account,
          positions: [...state.positions.values()],
          closedCycles: [...state.cycles.values()].filter((cycle) => cycle.status === 'CLOSED'),
          snapshots: await deps.repository.listSnapshots(userId),
        })
        portfolioValue = stats.portfolioValue
        totalPnl = stats.totalPnl

        if (fullySuccessful) {
          const completedAt = now().toISOString()
          const snap = buildSnapshot({
            id: `snapshot_${refreshId}`,
            refreshId,
            timestamp: completedAt,
            account: state.account,
            positions: [...state.positions.values()],
          })
          const saved = await deps.repository.saveSnapshot(userId, snap)
          snapshotId = saved.id

          state.account = {
            ...state.account,
            lastSuccessfulRefreshAt: completedAt,
            refreshLock: null,
            updatedAt: completedAt,
          }
          await deps.repository.saveAccount(userId, state.account)
          success = true
        } else {
          await releaseLock(deps.repository, userId, state.account, refreshId)
        }

        return {
          success,
          refreshId,
          startedAt,
          completedAt: now().toISOString(),
          processedCandles,
          processedPairs,
          executedOrders,
          updatedPositions,
          portfolioValue,
          totalPnl,
          snapshotId,
          warnings,
          errors,
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        errors.push(message)
        try {
          const current = await deps.repository.getAccount(userId)
          if (current) await releaseLock(deps.repository, userId, current, refreshId)
        } catch {
          // ignore unlock failure
        }
        return failureResult({
          refreshId,
          startedAt,
          completedAt: now().toISOString(),
          errors,
          warnings,
          processedCandles,
          processedPairs,
          executedOrders,
        })
      }
    },
  }
}

function relevantSymbols(openOrders: PaperOrder[], positions: PaperPosition[]): string[] {
  const set = new Set<string>()
  for (const order of openOrders) set.add(order.symbol)
  for (const position of positions) {
    if (moneyIsPositive(position.quantity) || moneyIsPositive(position.reservedQuantity)) {
      set.add(position.symbol)
    }
  }
  return [...set].sort()
}

/**
 * Open time of the last candle that no longer matters for `symbol`, or null when no open
 * order needs candles. Orders only react to candles after their creation, so idle gaps
 * between the stored cursor and the oldest open order are skipped.
 */
function candleStartCursor(
  state: PortfolioState,
  symbol: string,
  storedCursor: number | null,
): number | null {
  const createdTimes = [...state.orders.values()]
    .filter((order) => order.symbol === symbol && order.status === 'OPEN')
    .map((order) => Date.parse(order.createdAt))
    .filter((createdAt) => Number.isFinite(createdAt))
  if (createdTimes.length === 0) return null

  const oldest = Math.min(...createdTimes)
  const candleAtCreation = Math.floor(oldest / CANDLE_MS) * CANDLE_MS
  return Math.max(candleAtCreation, storedCursor ?? candleAtCreation)
}

async function acquireLock(
  repository: PaperTradingRepository,
  userId: string,
  refreshId: string,
  started: Date,
): Promise<{ ok: true; account: PaperAccount } | { ok: false; error: string }> {
  const nowMs = started.getTime()
  return repository.runLedgerTransaction(userId, async (tx) => {
    const account = await tx.getAccount()
    if (!account) return { ok: false, error: 'Paper trading account not found' }
    if (isRefreshLockActive(account, nowMs)) {
      return { ok: false, error: 'Refresh already in progress' }
    }

    const lock: PaperRefreshLock = {
      refreshId,
      lockedAt: started.toISOString(),
      expiresAt: new Date(nowMs + LOCK_TTL_MS).toISOString(),
    }
    const next: PaperAccount = {
      ...account,
      refreshLock: lock,
      updatedAt: started.toISOString(),
    }
    tx.saveAccount(next)
    return { ok: true, account: next }
  })
}

async function releaseLock(
  repository: PaperTradingRepository,
  userId: string,
  account: PaperAccount,
  refreshId: string,
): Promise<void> {
  if (account.refreshLock && account.refreshLock.refreshId !== refreshId) return
  await repository.saveAccount(userId, {
    ...account,
    refreshLock: null,
    updatedAt: new Date().toISOString(),
  })
}

function failureResult(partial: {
  refreshId: string
  startedAt: string
  completedAt: string
  errors: string[]
  warnings?: string[]
  processedCandles?: number
  processedPairs?: string[]
  executedOrders?: number
}): PaperTradingRefreshResult {
  return {
    success: false,
    refreshId: partial.refreshId,
    startedAt: partial.startedAt,
    completedAt: partial.completedAt,
    processedCandles: partial.processedCandles ?? 0,
    processedPairs: partial.processedPairs ?? [],
    executedOrders: partial.executedOrders ?? 0,
    updatedPositions: 0,
    portfolioValue: '0',
    totalPnl: '0',
    snapshotId: null,
    warnings: partial.warnings ?? [],
    errors: partial.errors,
  }
}
