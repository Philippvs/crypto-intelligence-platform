import { ValiError } from 'valibot'

import {
  afterCancelEntry,
  type PaperBracket,
  parsePlacePaperBracketInput,
  symbolFromAssetQuote,
  type PlacePaperBracketInput,
} from './brackets'
import { moneyAdd, moneyCmp, moneyIsPositive, moneyMul, moneySub, toMoneyString } from './money'
import { UnsupportedMarketError } from '../market/marketErrors'
import type { MarketDataProvider } from './marketData'
import type { PaperLedgerTransaction, PaperTradingRepository } from './repository'
import {
  buildInitialAccount,
  buildInitialSnapshot,
  isRefreshLockActive,
  parseCreatePaperOrderInput,
  parseUpdatePaperSettingsInput,
  type CreatePaperOrderInput,
  type PaperAccount,
  type PaperOrder,
  type PaperPosition,
  type UpdatePaperSettingsInput,
} from './schema'

export const PAPER_SCHEMA_HINT =
  'Expected paper trading payload with valid decimal strings and trading pairs.'

export type PaperTradingService = {
  ensureAccount: (userId: string) => Promise<{ account: PaperAccount; created: boolean }>
  getAccount: (userId: string) => Promise<PaperAccount | null>
  updateSettings: (userId: string, raw: unknown) => Promise<PaperAccount>
  createOrder: (userId: string, raw: unknown) => Promise<PaperOrder>
  cancelOrder: (userId: string, orderId: string) => Promise<PaperOrder>
  placeBracket: (userId: string, raw: unknown) => Promise<PaperBracket>
}

export function createPaperTradingService(deps: {
  repository: PaperTradingRepository
  marketData: Pick<MarketDataProvider, 'assertAvailable'>
  now?: () => Date
  createId?: () => string
}): PaperTradingService {
  const now = deps.now ?? (() => new Date())
  const createId = deps.createId ?? (() => crypto.randomUUID())

  return {
    async ensureAccount(userId) {
      const existing = await deps.repository.getAccount(userId)
      if (existing) return { account: existing, created: false }

      const nowIso = now().toISOString()
      const account = buildInitialAccount(nowIso)
      const snapshot = buildInitialSnapshot(nowIso)
      return deps.repository.createAccountIfAbsent(userId, account, snapshot)
    },

    async getAccount(userId) {
      return deps.repository.getAccount(userId)
    },

    async updateSettings(userId, raw) {
      let input: UpdatePaperSettingsInput
      try {
        input = parseUpdatePaperSettingsInput(raw)
      } catch (error) {
        if (error instanceof ValiError) {
          throw new Error(`${PAPER_SCHEMA_HINT} ${error.message}`)
        }
        throw error
      }

      return deps.repository.runLedgerTransaction(userId, async (tx) => {
        const account = await requireUnlockedAccount(tx, now())
        const updated: PaperAccount = {
          ...account,
          feeRate: input.feeRate ?? account.feeRate,
          allowedPairs: input.allowedPairs ?? account.allowedPairs,
          updatedAt: now().toISOString(),
        }
        tx.saveAccount(updated)
        return updated
      })
    },

    async createOrder(userId, raw) {
      let input: CreatePaperOrderInput
      try {
        input = parseCreatePaperOrderInput(raw)
      } catch (error) {
        if (error instanceof ValiError) {
          throw new Error(`${PAPER_SCHEMA_HINT} ${error.message}`)
        }
        throw error
      }

      await requireOwnedPaperExchange(deps.repository, userId, input.exchangeId)
      if (input.side === 'BUY') await assertMarketData(deps.marketData, input.symbol)

      return deps.repository.runLedgerTransaction(userId, async (tx) => {
        const account = await requireUnlockedAccount(tx, now())

        const openOrders = await tx.listOpenOrders()
        const position = await tx.getPosition(input.symbol)
        const nowIso = now().toISOString()
        const orderId = createId()

        if (input.side === 'BUY') {
          const notional = moneyMul(input.limitPrice, input.quantity)
          const fee = moneyMul(notional, account.feeRate)
          const totalCost = moneyAdd(notional, fee)
          if (moneyCmp(account.availableCash, totalCost) < 0) {
            throw new Error('Insufficient available cash for buy order including estimated fees')
          }

          const nextAccount: PaperAccount = {
            ...withPair(account, input.symbol),
            availableCash: moneySub(account.availableCash, totalCost),
            reservedCash: moneyAdd(account.reservedCash, totalCost),
            updatedAt: nowIso,
          }

          const order: PaperOrder = {
            id: orderId,
            symbol: input.symbol,
            side: 'BUY',
            type: 'LIMIT',
            limitPrice: input.limitPrice,
            quantity: input.quantity,
            status: 'OPEN',
            exchangeId: input.exchangeId,
            reservedCash: totalCost,
            createdAt: nowIso,
            ...(input.note ? { note: input.note } : {}),
            ...(input.strategyId ? { strategyId: input.strategyId } : {}),
          }

          tx.saveAccount(nextAccount)
          tx.saveOrder(order)
          return order
        }

        // SELL
        const availableQty = availablePositionQuantity(position, openOrders, input.symbol)
        if (moneyCmp(availableQty, input.quantity) < 0) {
          throw new Error('Insufficient available position quantity for sell order')
        }

        const order: PaperOrder = {
          id: orderId,
          symbol: input.symbol,
          side: 'SELL',
          type: 'LIMIT',
          limitPrice: input.limitPrice,
          quantity: input.quantity,
          status: 'OPEN',
          exchangeId: input.exchangeId,
          reservedQuantity: input.quantity,
          createdAt: nowIso,
          ...(input.note ? { note: input.note } : {}),
          ...(input.strategyId ? { strategyId: input.strategyId } : {}),
        }

        if (position) {
          const nextPosition: PaperPosition = {
            ...position,
            reservedQuantity: moneyAdd(position.reservedQuantity, input.quantity),
            updatedAt: nowIso,
          }
          tx.savePosition(nextPosition)
        }

        tx.saveOrder(order)
        return order
      })
    },

    async cancelOrder(userId, orderId) {
      return deps.repository.runLedgerTransaction(userId, async (tx) => {
        const account = await requireUnlockedAccount(tx, now())
        const order = await tx.getOrder(orderId)
        if (!order) throw new Error(`Order ${orderId} not found`)
        if (order.status !== 'OPEN') {
          throw new Error(`Order ${orderId} cannot be cancelled (status ${order.status})`)
        }

        if (order.role === 'STOP' || order.role === 'TAKE_PROFIT') {
          throw new Error('This order protects an open position and cannot be cancelled on its own')
        }

        const nowIso = now().toISOString()
        const cancelled: PaperOrder = {
          ...order,
          status: 'CANCELLED',
          cancelledAt: nowIso,
        }

        if (order.side === 'BUY' && order.reservedCash) {
          const nextAccount: PaperAccount = {
            ...account,
            availableCash: moneyAdd(account.availableCash, order.reservedCash),
            reservedCash: moneySub(account.reservedCash, order.reservedCash),
            updatedAt: nowIso,
          }
          tx.saveAccount(nextAccount)
        }

        if (order.side === 'SELL' && order.reservedQuantity) {
          const position = await tx.getPosition(order.symbol)
          if (position) {
            tx.savePosition({
              ...position,
              reservedQuantity: moneySub(position.reservedQuantity, order.reservedQuantity),
              updatedAt: nowIso,
            })
          }
        }

        if (order.role === 'ENTRY' && order.bracketId) {
          await cancelBracketEntry(tx, order.bracketId, order.id, nowIso)
        }

        tx.saveOrder(cancelled)
        return cancelled
      })
    },

    async placeBracket(userId, raw) {
      let input: PlacePaperBracketInput
      try {
        input = parsePlacePaperBracketInput(raw)
      } catch (error) {
        if (error instanceof ValiError) {
          throw new Error(`${PAPER_SCHEMA_HINT} ${error.message}`)
        }
        throw error
      }

      await requireOwnedPaperExchange(deps.repository, userId, input.exchangeId)
      const symbol = symbolFromAssetQuote(input.asset, input.quoteCurrency)
      await assertMarketData(deps.marketData, symbol)

      return deps.repository.runLedgerTransaction(userId, async (tx) => {
        const account = await requireUnlockedAccount(tx, now())

        const nowIso = now().toISOString()
        const bracketId = createId()
        const { plan } = input

        let workingAccount: PaperAccount = withPair(account, symbol)
        const orders: PaperOrder[] = []
        const entryOrderIds: string[] = []

        for (const entry of plan.entries) {
          const limitPrice = toMoneyString(entry.px)
          const quantity = toMoneyString(entry.sz)
          const notional = moneyMul(limitPrice, quantity)
          const fee = moneyMul(notional, workingAccount.feeRate)
          const totalCost = moneyAdd(notional, fee)
          if (moneyCmp(workingAccount.availableCash, totalCost) < 0) {
            throw new Error('Insufficient available cash for buy order including estimated fees')
          }

          const orderId = createId()
          entryOrderIds.push(orderId)
          workingAccount = {
            ...workingAccount,
            availableCash: moneySub(workingAccount.availableCash, totalCost),
            reservedCash: moneyAdd(workingAccount.reservedCash, totalCost),
            updatedAt: nowIso,
          }

          orders.push({
            id: orderId,
            symbol,
            side: 'BUY',
            type: 'LIMIT',
            limitPrice,
            quantity,
            status: 'OPEN',
            role: 'ENTRY',
            exchangeId: input.exchangeId,
            bracketId,
            reservedCash: totalCost,
            createdAt: nowIso,
          })
        }

        const stopOrderId = createId()
        const stopTriggerPx = toMoneyString(plan.stop.triggerPx)
        const stopPlannedQty = toMoneyString(plan.stop.sz)
        orders.push({
          id: stopOrderId,
          symbol,
          side: 'SELL',
          type: 'STOP_MARKET',
          limitPrice: stopTriggerPx,
          quantity: stopPlannedQty,
          status: 'CONDITIONAL',
          triggerPrice: stopTriggerPx,
          role: 'STOP',
          exchangeId: input.exchangeId,
          bracketId,
          ocoGroupId: bracketId,
          createdAt: nowIso,
        })

        const takeProfits = plan.takeProfits.map((tp) => {
          const tpOrderId = createId()
          const tpId = createId()
          orders.push({
            id: tpOrderId,
            symbol,
            side: 'SELL',
            type: 'LIMIT',
            limitPrice: toMoneyString(tp.px),
            quantity: toMoneyString(tp.sz),
            status: 'CONDITIONAL',
            role: 'TAKE_PROFIT',
            exchangeId: input.exchangeId,
            bracketId,
            ocoGroupId: bracketId,
            createdAt: nowIso,
          })
          return {
            id: tpId,
            px: toMoneyString(tp.px),
            plannedQty: toMoneyString(tp.sz),
            activatedQty: '0',
            filledQty: '0',
            workingOrderId: tpOrderId,
            activationLots: [],
          }
        })

        const bracket: PaperBracket = {
          id: bracketId,
          exchangeId: input.exchangeId,
          setupId: input.setupId,
          setupRevision: input.setupRevision,
          asset: input.asset,
          symbol,
          status: 'OPEN',
          quoteCurrency: input.quoteCurrency,
          quoteAmount: toMoneyString(plan.quoteAmount),
          ladderCount: plan.ladderCount,
          entryLow: toMoneyString(plan.entryLow),
          entryHigh: toMoneyString(plan.entryHigh),
          plannedTotalBase: toMoneyString(plan.totalBase),
          filledBase: '0',
          exitedBase: '0',
          processedFilledBase: '0',
          processedEntryFillIds: [],
          processedExitFillIds: [],
          protectedBase: '0',
          unprotectedBase: '0',
          protectionStatus: 'NOT_FILLED',
          protectionFailureReason: null,
          protectionFailureHistory: [],
          entryOrderIds,
          stop: {
            triggerPx: stopTriggerPx,
            rule: plan.stop.rule,
            plannedQty: stopPlannedQty,
            activatedQty: '0',
            filledQty: '0',
            workingOrderId: stopOrderId,
            activationLots: [],
          },
          takeProfits,
          createdAt: nowIso,
          updatedAt: nowIso,
        }

        tx.saveAccount(workingAccount)
        tx.saveBracket(bracket)
        for (const order of orders) tx.saveOrder(order)

        return bracket
      })
    },
  }
}

/** A trade without candles could never fill or stop out, so it must not be created. */
async function assertMarketData(
  marketData: Pick<MarketDataProvider, 'assertAvailable'>,
  symbol: string,
): Promise<void> {
  try {
    await marketData.assertAvailable(symbol)
  } catch (error) {
    if (error instanceof UnsupportedMarketError) {
      throw new Error(`${error.message}, so it cannot be simulated. Nothing was placed.`)
    }
    throw new Error(
      `Market data for ${symbol} is not reachable right now. Nothing was placed. Try again in a moment.`,
    )
  }
}

/** Remember a traded pair so it is offered again. */
function withPair(account: PaperAccount, symbol: string): PaperAccount {
  if (account.allowedPairs.includes(symbol)) return account
  return { ...account, allowedPairs: [...account.allowedPairs, symbol] }
}

export async function requireUnlockedAccount(
  tx: PaperLedgerTransaction,
  now: Date,
): Promise<PaperAccount> {
  const account = await tx.getAccount()
  if (!account) {
    throw new Error('Paper trading account not found; call ensurePaperAccount first')
  }
  // A running refresh works on its own copy of the ledger and would overwrite this change.
  if (isRefreshLockActive(account, now.getTime())) {
    throw new Error('A refresh is running. Try again in a moment.')
  }
  return account
}

export async function requireOwnedPaperExchange(
  repository: PaperTradingRepository,
  userId: string,
  exchangeId: string,
): Promise<void> {
  const exchange = await repository.getExchange(userId, exchangeId)
  if (!exchange || exchange.venue !== 'paper') {
    throw new Error('Paper exchange not found for this user')
  }
}

/** Drop an unfilled entry; once none is left and nothing was filled, cancel the exits too. */
async function cancelBracketEntry(
  tx: PaperLedgerTransaction,
  bracketId: string,
  entryOrderId: string,
  nowIso: string,
): Promise<void> {
  const bracket = await tx.getBracket(bracketId)
  if (!bracket || bracket.status !== 'OPEN') return

  const next = afterCancelEntry(bracket, entryOrderId)
  tx.saveBracket({ ...next, updatedAt: nowIso })
  if (next.status !== 'CANCELLED') return

  const exitOrderIds = [
    next.stop.workingOrderId,
    ...next.takeProfits.map((tp) => tp.workingOrderId),
  ]
  for (const exitOrderId of exitOrderIds) {
    if (!exitOrderId) continue
    const exit = await tx.getOrder(exitOrderId)
    if (exit?.status !== 'CONDITIONAL') continue
    tx.saveOrder({ ...exit, status: 'CANCELLED', cancelledAt: nowIso })
  }
}

export function availablePositionQuantity(
  position: PaperPosition | null,
  openOrders: PaperOrder[],
  symbol: string,
): string {
  if (!position || !moneyIsPositive(position.quantity)) return '0'
  const reservedFromOrders = openOrders
    .filter((order) => order.symbol === symbol && order.side === 'SELL' && order.status === 'OPEN')
    .reduce((sum, order) => moneyAdd(sum, order.reservedQuantity ?? order.quantity), '0')
  const reserved =
    moneyCmp(position.reservedQuantity, reservedFromOrders) >= 0
      ? position.reservedQuantity
      : reservedFromOrders
  const available = moneySub(position.quantity, reserved)
  return moneyCmp(available, '0') > 0 ? available : '0'
}
