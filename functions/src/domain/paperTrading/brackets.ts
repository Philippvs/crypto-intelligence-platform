import * as v from 'valibot'

import type { PaperOrder } from './schema'
import { moneyAdd, moneyCmp, moneyDiv, moneyIsPositive, moneyMul, moneySub } from './money'

const positiveNumberSchema = v.pipe(
  v.number(),
  v.check((value) => Number.isFinite(value) && value > 0, 'must be a positive number'),
)

const nonNegativeIntegerSchema = v.pipe(
  v.number(),
  v.check((value) => Number.isInteger(value) && value >= 0, 'must be a non-negative integer'),
)

const spotPlanEntrySchema = v.object({
  side: v.literal('buy'),
  ordType: v.literal('limit'),
  px: positiveNumberSchema,
  sz: positiveNumberSchema,
  quote: positiveNumberSchema,
})

const spotPlanStopRuleSchema = v.picklist(['from_setup', 'floor_minus_1pct'] as const)

const spotPlanStopSchema = v.object({
  side: v.literal('sell'),
  ordType: v.literal('stop-market'),
  triggerPx: positiveNumberSchema,
  sz: positiveNumberSchema,
  rule: spotPlanStopRuleSchema,
})

const spotPlanTakeProfitSchema = v.object({
  side: v.literal('sell'),
  ordType: v.literal('limit'),
  px: positiveNumberSchema,
  sz: positiveNumberSchema,
})

const spotOrderPlanWarningSchema = v.picklist([
  'missing_targets',
  'missing_stop',
  'stop_nudged_off_floor',
] as const)

export const spotOrderPlanOkSchema = v.object({
  ok: v.literal(true),
  mode: v.literal('preview'),
  market: v.literal('spot'),
  instrumentHint: v.pipe(v.string(), v.minLength(1)),
  quoteCurrency: v.pipe(
    v.string(),
    v.transform((value) => value.trim().toUpperCase()),
    v.minLength(1),
  ),
  quoteAmount: positiveNumberSchema,
  ladderCount: v.pipe(
    v.number(),
    v.check(
      (value) => Number.isInteger(value) && value >= 1 && value <= 20,
      'invalid ladder count',
    ),
  ),
  entryLow: positiveNumberSchema,
  entryHigh: positiveNumberSchema,
  entries: v.pipe(v.array(spotPlanEntrySchema), v.minLength(1, 'entries must not be empty')),
  totalBase: positiveNumberSchema,
  stop: spotPlanStopSchema,
  takeProfits: v.array(spotPlanTakeProfitSchema),
  warnings: v.array(spotOrderPlanWarningSchema),
})

export type SpotOrderPlanOkParsed = v.InferOutput<typeof spotOrderPlanOkSchema>

export type PaperBracketStop = {
  triggerPx: string
  rule: 'from_setup' | 'floor_minus_1pct'
  plannedQty: string
  activatedQty: string
  filledQty: string
  workingOrderId: string | null
}

export type PaperBracketTakeProfit = {
  id: string
  px: string
  plannedQty: string
  activatedQty: string
  filledQty: string
  workingOrderId: string | null
}

export type PaperBracketStatus = 'OPEN' | 'CLOSED' | 'CANCELLED'

export type PaperBracket = {
  id: string
  exchangeId: string
  setupId: string
  setupRevision: number
  asset: string
  symbol: string
  status: PaperBracketStatus
  quoteCurrency: string
  quoteAmount: string
  ladderCount: number
  entryLow: string
  entryHigh: string
  plannedTotalBase: string
  filledBase: string
  exitedBase: string
  entryOrderIds: string[]
  stop: PaperBracketStop
  takeProfits: PaperBracketTakeProfit[]
  createdAt: string
  updatedAt: string
}

const placePaperBracketInputSchema = v.object({
  exchangeId: v.pipe(
    v.string(),
    v.transform((value) => value.trim()),
    v.minLength(1),
  ),
  setupId: v.pipe(
    v.string(),
    v.transform((value) => value.trim()),
    v.minLength(1),
  ),
  setupRevision: nonNegativeIntegerSchema,
  asset: v.pipe(
    v.string(),
    v.transform((value) => value.trim()),
    v.minLength(1),
  ),
  quoteCurrency: v.pipe(
    v.string(),
    v.transform((value) => value.trim().toUpperCase()),
    v.minLength(1),
  ),
  direction: v.picklist(['long', 'short'] as const),
  plan: spotOrderPlanOkSchema,
})

export type PlacePaperBracketInput = {
  exchangeId: string
  setupId: string
  setupRevision: number
  asset: string
  quoteCurrency: string
  plan: SpotOrderPlanOkParsed
}

export function symbolFromAssetQuote(asset: string, quoteCurrency: string): string {
  const base = asset.trim().toUpperCase()
  const quote = quoteCurrency.trim().toUpperCase()
  return `${base}/${quote}`
}

export function parsePlacePaperBracketInput(raw: unknown): PlacePaperBracketInput {
  const input = v.parse(placePaperBracketInputSchema, raw)
  if (input.direction !== 'long') {
    throw new Error('short_not_supported')
  }

  return {
    exchangeId: input.exchangeId,
    setupId: input.setupId,
    setupRevision: input.setupRevision,
    asset: input.asset,
    quoteCurrency: input.quoteCurrency,
    plan: input.plan,
  }
}

export type ActivateBracketOnEntryFillOptions = {
  activationCandleOpenTime?: number
  updatedAt?: string
}

export type ActivateBracketOnEntryFillResult = {
  bracket: PaperBracket
  orders: PaperOrder[]
}

export type ApplyOcoAfterExitFillResult = {
  bracket: PaperBracket
  orders: PaperOrder[]
  appliedFillQty: string
}

function replaceOrder(orders: PaperOrder[], orderId: string, next: PaperOrder): PaperOrder[] {
  return orders.map((order) => (order.id === orderId ? next : order))
}

function splitProportionalAcrossTakeProfits(
  fillQty: string,
  takeProfits: PaperBracketTakeProfit[],
  plannedTotalBase: string,
): string[] {
  if (takeProfits.length === 0) return []
  const shares: string[] = []
  let allocated = '0'
  for (let i = 0; i < takeProfits.length; i++) {
    if (i === takeProfits.length - 1) {
      shares.push(moneySub(fillQty, allocated))
    } else {
      const portion = moneyMul(fillQty, moneyDiv(takeProfits[i].plannedQty, plannedTotalBase))
      shares.push(portion)
      allocated = moneyAdd(allocated, portion)
    }
  }
  return shares
}

function workingLegQty(activatedQty: string, filledQty: string): string {
  const working = moneySub(activatedQty, filledQty)
  return moneyCmp(working, '0') > 0 ? working : '0'
}

function syncStopWorkingOrder(
  order: PaperOrder,
  protectedBase: string,
  options: ActivateBracketOnEntryFillOptions | undefined,
): PaperOrder {
  if (moneyCmp(protectedBase, '0') <= 0) {
    if (order.status === 'CONDITIONAL') return order
    return {
      ...order,
      status: 'CANCELLED',
      quantity: '0',
      reservedQuantity: undefined,
      cancelledAt: options?.updatedAt ?? order.cancelledAt,
    }
  }

  const promoted: PaperOrder = {
    ...order,
    status: 'OPEN',
    quantity: protectedBase,
    reservedQuantity: protectedBase,
  }
  if (options?.activationCandleOpenTime !== undefined) {
    return { ...promoted, exitEligibleAfterOpenTime: options.activationCandleOpenTime }
  }
  return promoted
}

function syncTakeProfitWorkingOrder(
  order: PaperOrder,
  activatedQty: string,
  filledQty: string,
  options: ActivateBracketOnEntryFillOptions | undefined,
): PaperOrder {
  const working = workingLegQty(activatedQty, filledQty)
  if (!moneyIsPositive(activatedQty) || moneyCmp(working, '0') <= 0) {
    if (order.status === 'CONDITIONAL') return order
    return {
      ...order,
      status: 'CANCELLED',
      quantity: '0',
      reservedQuantity: undefined,
      cancelledAt: options?.updatedAt ?? order.cancelledAt,
    }
  }

  const promoted: PaperOrder = {
    ...order,
    status: 'OPEN',
    quantity: working,
    reservedQuantity: undefined,
  }
  if (options?.activationCandleOpenTime !== undefined) {
    return { ...promoted, exitEligibleAfterOpenTime: options.activationCandleOpenTime }
  }
  return promoted
}

export function activateBracketOnEntryFill(
  bracket: PaperBracket,
  orders: PaperOrder[],
  fillQty: string,
  options?: ActivateBracketOnEntryFillOptions,
): ActivateBracketOnEntryFillResult {
  if (!moneyIsPositive(fillQty)) {
    throw new Error('fill_qty_must_be_positive')
  }

  const updatedAt = options?.updatedAt ?? bracket.updatedAt
  const filledBase = moneyAdd(bracket.filledBase, fillQty)
  const stopActivated = moneyAdd(bracket.stop.activatedQty, fillQty)
  const tpShares = splitProportionalAcrossTakeProfits(
    fillQty,
    bracket.takeProfits,
    bracket.plannedTotalBase,
  )

  const takeProfits = bracket.takeProfits.map((tp, index) => ({
    ...tp,
    activatedQty: moneyAdd(tp.activatedQty, tpShares[index] ?? '0'),
  }))

  const protectedBase = moneySub(filledBase, bracket.exitedBase)
  let nextOrders = orders
  const stopOrderId = bracket.stop.workingOrderId
  if (stopOrderId) {
    const stopOrder = orders.find((order) => order.id === stopOrderId)
    if (stopOrder) {
      nextOrders = replaceOrder(
        nextOrders,
        stopOrderId,
        syncStopWorkingOrder(stopOrder, protectedBase, options),
      )
    }
  }

  for (const tp of takeProfits) {
    if (!tp.workingOrderId) continue
    const tpOrder = nextOrders.find((order) => order.id === tp.workingOrderId)
    if (!tpOrder) continue
    nextOrders = replaceOrder(
      nextOrders,
      tp.workingOrderId,
      syncTakeProfitWorkingOrder(tpOrder, tp.activatedQty, tp.filledQty, options),
    )
  }

  return {
    bracket: {
      ...bracket,
      filledBase,
      stop: { ...bracket.stop, activatedQty: stopActivated },
      takeProfits,
      updatedAt,
    },
    orders: nextOrders,
  }
}

function clampExitFillQty(filledBase: string, exitedBase: string, fillQty: string): string {
  const protectedBase = moneySub(filledBase, exitedBase)
  if (moneyCmp(fillQty, protectedBase) > 0) {
    return moneyCmp(protectedBase, '0') > 0 ? protectedBase : '0'
  }
  return fillQty
}

function trimTakeProfitWorkingToBudget(
  orders: PaperOrder[],
  takeProfits: PaperBracketTakeProfit[],
  budget: string,
  cancelledAt: string | undefined,
): { orders: PaperOrder[]; takeProfits: PaperBracketTakeProfit[] } {
  if (moneyCmp(budget, '0') <= 0) {
    let nextOrders = orders
    const nextTakeProfits = takeProfits.map((tp) => {
      if (!tp.workingOrderId) return tp
      const order = nextOrders.find((entry) => entry.id === tp.workingOrderId)
      if (!order || order.status !== 'OPEN') return tp
      nextOrders = replaceOrder(nextOrders, tp.workingOrderId, {
        ...order,
        status: 'CANCELLED',
        quantity: '0',
        reservedQuantity: undefined,
        cancelledAt,
      })
      return tp
    })
    return { orders: nextOrders, takeProfits: nextTakeProfits }
  }

  let remaining = budget
  let nextOrders = orders
  for (let i = takeProfits.length - 1; i >= 0; i--) {
    const tp = takeProfits[i]
    if (!tp.workingOrderId) continue
    const order = nextOrders.find((entry) => entry.id === tp.workingOrderId)
    if (!order || order.status !== 'OPEN') continue

    const working = workingLegQty(tp.activatedQty, tp.filledQty)
    if (moneyCmp(working, '0') <= 0) continue

    if (moneyCmp(working, remaining) <= 0) {
      remaining = moneySub(remaining, working)
      continue
    }

    if (moneyCmp(remaining, '0') <= 0) {
      nextOrders = replaceOrder(nextOrders, tp.workingOrderId, {
        ...order,
        status: 'CANCELLED',
        quantity: '0',
        reservedQuantity: undefined,
        cancelledAt,
      })
      continue
    }

    nextOrders = replaceOrder(nextOrders, tp.workingOrderId, {
      ...order,
      quantity: remaining,
      reservedQuantity: undefined,
    })
    remaining = '0'
  }

  return { orders: nextOrders, takeProfits }
}

export function applyOcoAfterExitFill(
  bracket: PaperBracket,
  orders: PaperOrder[],
  leg: 'STOP' | 'TAKE_PROFIT',
  fillQty: string,
  takeProfitId?: string,
): ApplyOcoAfterExitFillResult {
  if (!moneyIsPositive(fillQty)) {
    throw new Error('fill_qty_must_be_positive')
  }

  const appliedFillQty = clampExitFillQty(bracket.filledBase, bracket.exitedBase, fillQty)
  if (!moneyIsPositive(appliedFillQty)) {
    return { bracket, orders, appliedFillQty: '0' }
  }

  const exitedBase = moneyAdd(bracket.exitedBase, appliedFillQty)
  let nextOrders = orders
  const cancelledAt = bracket.updatedAt

  if (leg === 'TAKE_PROFIT') {
    const tpIndex = bracket.takeProfits.findIndex((tp) => tp.id === takeProfitId)
    if (tpIndex < 0) {
      throw new Error('take_profit_not_found')
    }

    const takeProfits = bracket.takeProfits.map((tp, index) =>
      index === tpIndex ? { ...tp, filledQty: moneyAdd(tp.filledQty, appliedFillQty) } : tp,
    )
    const tp = takeProfits[tpIndex]

    if (tp.workingOrderId) {
      const tpOrder = nextOrders.find((order) => order.id === tp.workingOrderId)
      if (tpOrder) {
        nextOrders = replaceOrder(
          nextOrders,
          tp.workingOrderId,
          syncTakeProfitWorkingOrder(tpOrder, tp.activatedQty, tp.filledQty, undefined),
        )
      }
    }

    const protectedBase = moneySub(bracket.filledBase, exitedBase)
    const stopOrderId = bracket.stop.workingOrderId
    if (stopOrderId) {
      const stopOrder = nextOrders.find((order) => order.id === stopOrderId)
      if (stopOrder && stopOrder.status === 'OPEN') {
        if (moneyCmp(protectedBase, '0') <= 0) {
          nextOrders = replaceOrder(nextOrders, stopOrderId, {
            ...stopOrder,
            status: 'CANCELLED',
            quantity: '0',
            reservedQuantity: undefined,
            cancelledAt,
          })
        } else {
          nextOrders = replaceOrder(nextOrders, stopOrderId, {
            ...stopOrder,
            quantity: protectedBase,
            reservedQuantity: protectedBase,
          })
        }
      }
    }

    return {
      bracket: {
        ...bracket,
        exitedBase,
        takeProfits,
        updatedAt: cancelledAt,
      },
      orders: nextOrders,
      appliedFillQty,
    }
  }

  const stopFilledQty = moneyAdd(bracket.stop.filledQty, appliedFillQty)
  let takeProfits = bracket.takeProfits

  const protectedBase = moneySub(bracket.filledBase, exitedBase)
  const stopOrderId = bracket.stop.workingOrderId
  if (stopOrderId) {
    const stopOrder = nextOrders.find((order) => order.id === stopOrderId)
    if (stopOrder) {
      nextOrders = replaceOrder(
        nextOrders,
        stopOrderId,
        syncStopWorkingOrder(stopOrder, protectedBase, undefined),
      )
    }
  }
  const stopWorking = workingLegQty(bracket.stop.activatedQty, stopFilledQty)
  const tpBudget = moneySub(protectedBase, stopWorking)
  const trimmed = trimTakeProfitWorkingToBudget(nextOrders, takeProfits, tpBudget, cancelledAt)
  nextOrders = trimmed.orders
  takeProfits = trimmed.takeProfits

  return {
    bracket: {
      ...bracket,
      exitedBase,
      stop: { ...bracket.stop, filledQty: stopFilledQty },
      takeProfits,
      updatedAt: cancelledAt,
    },
    orders: nextOrders,
    appliedFillQty,
  }
}

export function afterCancelEntry(bracket: PaperBracket, cancelledOrderId: string): PaperBracket {
  const remainingEntryIds = bracket.entryOrderIds.filter((id) => id !== cancelledOrderId)
  const protectedBase = moneySub(bracket.filledBase, bracket.exitedBase)
  const hasProtection = moneyIsPositive(protectedBase)
  const hasRemainingEntries = remainingEntryIds.length > 0

  let status: PaperBracketStatus = bracket.status
  if (hasProtection || hasRemainingEntries) {
    status = 'OPEN'
  } else {
    status = 'CANCELLED'
  }

  return {
    ...bracket,
    status,
    entryOrderIds: remainingEntryIds,
    stop: { ...bracket.stop },
    takeProfits: bracket.takeProfits.map((tp) => ({ ...tp })),
  }
}
