import * as v from 'valibot'

import { reconcileBracketProtection, type PaperBracket } from './brackets'
import type { MarketDataProvider } from './marketData'
import { moneyAdd, moneyCmp, moneyIsPositive, moneyMul, moneySub } from './money'
import { applyFill, type PortfolioState } from './portfolio'
import type { PaperRefreshService } from './refresh'
import type { PaperLedgerTransaction, PaperTradingRepository } from './repository'
import {
  PAPER_EXECUTION_MODEL,
  tradingPairSchema,
  type PaperAccount,
  type PaperFill,
  type PaperOrder,
} from './schema'
import { requireOwnedPaperExchange, requireUnlockedAccount } from './service'

const closePositionInputSchema = v.object({
  symbol: tradingPairSchema,
  exchangeId: v.pipe(v.string(), v.trim(), v.minLength(1, 'exchangeId is required')),
})

export type ClosePositionResult =
  | { outcome: 'CLOSED'; fill: PaperFill; cancelledOrders: number }
  /** The stop, a take-profit, or a sell order had already sold everything. */
  | { outcome: 'ALREADY_CLOSED' }

export type PaperCloseService = {
  close: (userId: string, raw: unknown) => Promise<ClosePositionResult>
}

export function createPaperCloseService(deps: {
  repository: PaperTradingRepository
  marketData: Pick<MarketDataProvider, 'fetchLatestPrices'>
  refresh: PaperRefreshService
  now?: () => Date
  createId?: () => string
}): PaperCloseService {
  const now = deps.now ?? (() => new Date())
  const createId = deps.createId ?? (() => crypto.randomUUID())

  return {
    async close(userId, raw) {
      const { symbol, exchangeId } = v.parse(closePositionInputSchema, raw)
      await requireOwnedPaperExchange(deps.repository, userId, exchangeId)
      const before = await deps.repository.getPosition(userId, symbol)
      if (!before || !moneyIsPositive(before.quantity)) {
        throw new Error(`No open ${symbol} position to close`)
      }

      // A stop or take-profit that was hit since the last refresh must win over today's price.
      const refreshed = await deps.refresh.refresh(userId)
      if (!refreshed.processedPairs.includes(symbol)) {
        const reason = refreshed.errors[0] ?? `No current market data for ${symbol}`
        throw new Error(`${reason}. Nothing was closed. Try again in a moment.`)
      }

      const [quote] = await deps.marketData.fetchLatestPrices([symbol])
      if (quote === undefined || !moneyIsPositive(quote.price)) {
        throw new Error(
          `No current price for ${symbol}. Nothing was closed. Try again in a moment.`,
        )
      }

      return deps.repository.runLedgerTransaction(userId, (tx) =>
        closeInTransaction(tx, { symbol, exchangeId, price: quote.price, now: now(), createId }),
      )
    },
  }
}

function holdsPosition(bracket: PaperBracket): boolean {
  return moneyCmp(bracket.filledBase, bracket.exitedBase) > 0
}

function releaseCash(account: PaperAccount, amount: string): PaperAccount {
  return {
    ...account,
    availableCash: moneyAdd(account.availableCash, amount),
    reservedCash: moneySub(account.reservedCash, amount),
  }
}

async function closeInTransaction(
  tx: PaperLedgerTransaction,
  input: {
    symbol: string
    exchangeId: string
    price: string
    now: Date
    createId: () => string
  },
): Promise<ClosePositionResult> {
  const { symbol, price, createId } = input
  const nowIso = input.now.toISOString()
  const account = await requireUnlockedAccount(tx, input.now)
  const position = await tx.getPosition(symbol)
  if (!position || !moneyIsPositive(position.quantity)) return { outcome: 'ALREADY_CLOSED' }

  const cycle = await tx.getOpenCycle(symbol)
  const brackets = (await tx.listOpenBrackets()).filter(
    (bracket) => bracket.symbol === symbol && holdsPosition(bracket),
  )
  const bracketIds = new Set(brackets.map((bracket) => bracket.id))
  const openOrders = (await tx.listOpenOrders()).filter((order) => order.symbol === symbol)
  const exitIds = brackets.flatMap((bracket) => [
    bracket.stop.workingOrderId,
    ...bracket.takeProfits.map((leg) => leg.workingOrderId),
  ])
  const exits = await Promise.all(
    exitIds.filter((id): id is string => id !== null).map((id) => tx.getOrder(id)),
  )

  // Everything that belongs to the closed trades, plus sells that have nothing left to sell.
  const toCancel = new Map<string, PaperOrder>()
  for (const order of openOrders) {
    const ofClosedTrade = order.bracketId !== undefined && bracketIds.has(order.bracketId)
    if (ofClosedTrade || order.side === 'SELL') toCancel.set(order.id, order)
  }
  for (const exit of exits) {
    if (exit !== null && (exit.status === 'OPEN' || exit.status === 'CONDITIONAL')) {
      toCancel.set(exit.id, exit)
    }
  }
  const cancelled = [...toCancel.values()].map((order): PaperOrder => ({
    ...order,
    status: 'CANCELLED',
    cancelledAt: nowIso,
  }))
  const releasedCash = cancelled
    .filter((order) => order.side === 'BUY')
    .reduce((sum, order) => moneyAdd(sum, order.reservedCash ?? '0'), '0')

  const closeOrder: PaperOrder = {
    id: createId(),
    symbol,
    side: 'SELL',
    type: 'LIMIT',
    limitPrice: price,
    quantity: position.quantity,
    status: 'OPEN',
    exchangeId: input.exchangeId,
    note: 'Position closed at the current price',
    createdAt: nowIso,
  }
  const notional = moneyMul(price, position.quantity)
  const fill: PaperFill = {
    id: `${closeOrder.id}_close`,
    orderId: closeOrder.id,
    symbol,
    side: 'SELL',
    price,
    quantity: position.quantity,
    notional,
    fee: moneyMul(notional, account.feeRate),
    candleTimestamp: nowIso,
    executedAt: nowIso,
    executionModel: PAPER_EXECUTION_MODEL,
    refreshId: `close_${closeOrder.id}`,
    exchangeId: input.exchangeId,
  }

  const state: PortfolioState = {
    account: releaseCash(account, releasedCash),
    positions: new Map([[symbol, { ...position, currentPrice: price, priceUpdatedAt: nowIso }]]),
    orders: new Map([[closeOrder.id, closeOrder]]),
    cycles: new Map(cycle === null ? [] : [[cycle.id, cycle]]),
  }
  applyFill({ state, fill, nowIso, createCycleId: createId })

  tx.saveAccount(state.account)
  tx.createFill(fill)
  for (const order of [...state.orders.values(), ...cancelled]) tx.saveOrder(order)
  for (const next of state.positions.values()) {
    tx.savePosition({
      ...next,
      reservedQuantity: '0',
      unrealizedPnl: '0',
      valuationStale: false,
    })
  }
  for (const next of state.cycles.values()) tx.saveCycle(next)
  for (const bracket of brackets) {
    const exited = { ...bracket, exitedBase: bracket.filledBase, protectionFailureReason: null }
    const { bracket: settled } = reconcileBracketProtection(exited, cancelled, {
      updatedAt: nowIso,
    })
    tx.saveBracket({ ...settled, status: 'CLOSED' })
  }

  return { outcome: 'CLOSED', fill, cancelledOrders: cancelled.length }
}
