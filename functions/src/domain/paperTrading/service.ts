import { ValiError } from 'valibot'

import {
  type PaperBracket,
  parsePlacePaperBracketInput,
  symbolFromAssetQuote,
  type PlacePaperBracketInput,
} from './brackets'
import { moneyAdd, moneyCmp, moneyIsPositive, moneyMul, moneySub, toMoneyString } from './money'
import type { PaperTradingRepository } from './repository'
import {
  buildInitialAccount,
  buildInitialSnapshot,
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

      const account = await requireAccount(deps.repository, userId)
      const updated: PaperAccount = {
        ...account,
        feeRate: input.feeRate ?? account.feeRate,
        allowedPairs: input.allowedPairs ?? account.allowedPairs,
        updatedAt: now().toISOString(),
      }
      return deps.repository.saveAccount(userId, updated)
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

      const account = await requireAccount(deps.repository, userId)
      if (!account.allowedPairs.includes(input.symbol)) {
        throw new Error(`Trading pair ${input.symbol} is not enabled for this paper account`)
      }

      const openOrders = await deps.repository.listOpenOrders(userId)
      const position = await deps.repository.getPosition(userId, input.symbol)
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
          ...account,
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
          reservedCash: totalCost,
          createdAt: nowIso,
          ...(input.note ? { note: input.note } : {}),
          ...(input.strategyId ? { strategyId: input.strategyId } : {}),
        }

        await deps.repository.saveAccount(userId, nextAccount)
        return deps.repository.saveOrder(userId, order)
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
        await deps.repository.savePosition(userId, nextPosition)
      }

      return deps.repository.saveOrder(userId, order)
    },

    async cancelOrder(userId, orderId) {
      const account = await requireAccount(deps.repository, userId)
      const order = await deps.repository.getOrder(userId, orderId)
      if (!order) throw new Error(`Order ${orderId} not found`)
      if (order.status !== 'OPEN') {
        throw new Error(`Order ${orderId} cannot be cancelled (status ${order.status})`)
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
        await deps.repository.saveAccount(userId, nextAccount)
      }

      if (order.side === 'SELL' && order.reservedQuantity) {
        const position = await deps.repository.getPosition(userId, order.symbol)
        if (position) {
          await deps.repository.savePosition(userId, {
            ...position,
            reservedQuantity: moneySub(position.reservedQuantity, order.reservedQuantity),
            updatedAt: nowIso,
          })
        }
      }

      return deps.repository.saveOrder(userId, cancelled)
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

      const account = await requireAccount(deps.repository, userId)
      const symbol = symbolFromAssetQuote(input.asset, input.quoteCurrency)
      if (!account.allowedPairs.includes(symbol)) {
        throw new Error(`Trading pair ${symbol} is not enabled for this paper account`)
      }

      const nowIso = now().toISOString()
      const bracketId = createId()
      const { plan } = input

      let workingAccount: PaperAccount = account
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

      await deps.repository.commitPlaceBracketBatch({
        userId,
        account: workingAccount,
        bracket,
        orders,
      })

      return bracket
    },
  }
}

async function requireAccount(
  repository: PaperTradingRepository,
  userId: string,
): Promise<PaperAccount> {
  const account = await repository.getAccount(userId)
  if (!account) {
    throw new Error('Paper trading account not found; call ensurePaperAccount first')
  }
  return account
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
