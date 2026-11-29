import * as v from 'valibot'

import type { PaperOrder } from './schema'
import { moneyAdd, moneyCmp, moneyDiv, moneyIsPositive, moneyMul, moneySub } from './money'
import {
  measureProtectionCover,
  syncProtectionFields,
  type PaperBracketProtectionStatus,
  type ProtectionFailureRecord,
} from './protection'

export type { PaperBracketProtectionStatus, ProtectionFailureRecord }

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

export type PaperBracketActivationLot = {
  qty: string
  eligibleAfterOpenTime: number
}

export type PaperBracketStop = {
  triggerPx: string
  rule: 'from_setup' | 'floor_minus_1pct'
  plannedQty: string
  activatedQty: string
  filledQty: string
  workingOrderId: string | null
  activationLots: PaperBracketActivationLot[]
}

export type PaperBracketTakeProfit = {
  id: string
  px: string
  plannedQty: string
  activatedQty: string
  filledQty: string
  workingOrderId: string | null
  activationLots: PaperBracketActivationLot[]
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
  /** Fills that have run through allocation logic (not proof of successful cover). */
  processedFilledBase: string
  processedEntryFillIds: string[]
  processedExitFillIds: string[]
  /** Remaining base covered by both SL and TP working exits (not SL+TP sum). */
  protectedBase: string
  unprotectedBase: string
  protectionStatus: PaperBracketProtectionStatus
  protectionFailureReason: string | null
  protectionFailureHistory: ProtectionFailureRecord[]
  entryOrderIds: string[]
  stop: PaperBracketStop
  takeProfits: PaperBracketTakeProfit[]
  createdAt: string
  updatedAt: string
}

/** Defaults for older in-memory fixtures / partial writes. */
export function withProtectionDefaults(bracket: PaperBracket): PaperBracket {
  return {
    ...bracket,
    processedFilledBase: bracket.processedFilledBase ?? '0',
    processedEntryFillIds: bracket.processedEntryFillIds ?? [],
    processedExitFillIds: bracket.processedExitFillIds ?? [],
    protectedBase: bracket.protectedBase ?? '0',
    unprotectedBase: bracket.unprotectedBase ?? '0',
    protectionStatus: bracket.protectionStatus ?? 'NOT_FILLED',
    protectionFailureReason: bracket.protectionFailureReason ?? null,
    protectionFailureHistory: bracket.protectionFailureHistory ?? [],
  }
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
  /** Idempotency key; replay is a no-op when already in processedEntryFillIds. */
  fillId?: string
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

export function splitProportionalAcrossTakeProfits(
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

function moneyMinNonNegative(a: string, b: string): string {
  return moneyCmp(a, b) <= 0 ? a : b
}

type ExitOrderCloseReason = 'FILLED' | 'OCO_CANCELLED' | 'UNCHANGED'

function closeExitOrder(
  order: PaperOrder,
  reason: ExitOrderCloseReason,
  updatedAt: string | undefined,
): PaperOrder {
  if (order.status === 'FILLED' || reason === 'UNCHANGED' || order.status === 'CONDITIONAL') {
    return order
  }
  if (reason === 'FILLED') {
    return {
      ...order,
      status: 'FILLED',
      reservedQuantity: '0',
      filledAt: updatedAt ?? order.filledAt,
    }
  }
  return {
    ...order,
    status: 'CANCELLED',
    quantity: '0',
    reservedQuantity: '0',
    cancelledAt: updatedAt ?? order.cancelledAt,
  }
}

function openStopOrder(order: PaperOrder, protectedBase: string): PaperOrder {
  return {
    ...order,
    status: 'OPEN',
    quantity: protectedBase,
    reservedQuantity: protectedBase,
  }
}

function openTakeProfitOrder(order: PaperOrder, workingQty: string): PaperOrder {
  return {
    ...order,
    status: 'OPEN',
    quantity: workingQty,
    reservedQuantity: '0',
  }
}

function appendActivationLot(
  lots: PaperBracketActivationLot[],
  qty: string,
  eligibleAfterOpenTime: number,
): PaperBracketActivationLot[] {
  if (!moneyIsPositive(qty)) return lots
  return [...lots, { qty, eligibleAfterOpenTime }]
}

function bookOcoSupersededTpLeg(
  tp: PaperBracketTakeProfit,
  bookedQty: string,
): PaperBracketTakeProfit {
  if (!moneyIsPositive(bookedQty)) return tp
  return { ...tp, filledQty: moneyAdd(tp.filledQty, bookedQty) }
}

function trimTakeProfitsToPool(
  orders: PaperOrder[],
  takeProfits: PaperBracketTakeProfit[],
  poolBudget: string,
  updatedAt: string,
): { orders: PaperOrder[]; takeProfits: PaperBracketTakeProfit[] } {
  const openLegs = takeProfits
    .map((tp) => ({ tp, working: workingLegQty(tp.activatedQty, tp.filledQty) }))
    .filter((row) => moneyCmp(row.working, '0') > 0)

  if (openLegs.length === 0) {
    return { orders, takeProfits }
  }

  const totalWorking = openLegs.reduce((sum, row) => moneyAdd(sum, row.working), '0')
  let nextOrders = orders
  let nextTakeProfits = takeProfits

  if (moneyCmp(totalWorking, poolBudget) <= 0) {
    for (const { tp, working } of openLegs) {
      if (!tp.workingOrderId) continue
      const tpOrder = nextOrders.find((order) => order.id === tp.workingOrderId)
      if (!tpOrder || tpOrder.status === 'FILLED' || tpOrder.status === 'CONDITIONAL') continue
      nextOrders = replaceOrder(
        nextOrders,
        tp.workingOrderId,
        openTakeProfitOrder(tpOrder, working),
      )
    }
    return { orders: nextOrders, takeProfits: nextTakeProfits }
  }

  let allocated = '0'
  for (let i = 0; i < openLegs.length; i++) {
    const { tp, working } = openLegs[i]
    if (!tp.workingOrderId) continue
    const tpOrder = nextOrders.find((order) => order.id === tp.workingOrderId)
    if (!tpOrder || tpOrder.status === 'FILLED' || tpOrder.status === 'CONDITIONAL') continue

    const share =
      i === openLegs.length - 1
        ? moneySub(poolBudget, allocated)
        : moneyMul(poolBudget, moneyDiv(working, totalWorking))
    if (i < openLegs.length - 1) {
      allocated = moneyAdd(allocated, share)
    }

    const reducedBy = moneySub(working, share)
    if (moneyCmp(reducedBy, '0') > 0) {
      nextTakeProfits = nextTakeProfits.map((row) =>
        row.id === tp.id ? bookOcoSupersededTpLeg(row, reducedBy) : row,
      )
    }

    if (moneyCmp(share, '0') > 0) {
      nextOrders = replaceOrder(nextOrders, tp.workingOrderId, openTakeProfitOrder(tpOrder, share))
    } else {
      nextOrders = replaceOrder(
        nextOrders,
        tp.workingOrderId,
        closeExitOrder(tpOrder, 'OCO_CANCELLED', updatedAt),
      )
    }
  }

  return { orders: nextOrders, takeProfits: nextTakeProfits }
}

type ReconcileOcoOrdersInput = {
  bracket: PaperBracket
  orders: PaperOrder[]
  protectedBase: string
  updatedAt: string
  /** Stop leg just finished trading (working hit zero from stop fills). */
  stopLegCompleted?: boolean
  /** TP leg id that just finished trading on its own fill. */
  filledTakeProfitId?: string
  /** Stop fill just ran — book TP slice superseded by stop carrying the pool. */
  afterStopFill?: boolean
}

function reconcileOcoOrders(input: ReconcileOcoOrdersInput): {
  bracket: PaperBracket
  orders: PaperOrder[]
} {
  const { protectedBase, updatedAt } = input
  let bracket = input.bracket
  let orders = input.orders

  const stopWorking = workingLegQty(bracket.stop.activatedQty, bracket.stop.filledQty)
  const stopOrderId = bracket.stop.workingOrderId
  let stopHoldsPool = false
  if (stopOrderId) {
    const stopOrder = orders.find((order) => order.id === stopOrderId)
    if (stopOrder && stopOrder.status !== 'FILLED') {
      if (
        moneyCmp(protectedBase, '0') > 0 &&
        moneyCmp(stopWorking, '0') > 0 &&
        !input.stopLegCompleted
      ) {
        orders = replaceOrder(orders, stopOrderId, openStopOrder(stopOrder, protectedBase))
        stopHoldsPool = true
      } else if (input.stopLegCompleted) {
        orders = replaceOrder(orders, stopOrderId, closeExitOrder(stopOrder, 'FILLED', updatedAt))
      } else if (stopOrder.status === 'OPEN') {
        orders = replaceOrder(
          orders,
          stopOrderId,
          closeExitOrder(stopOrder, 'OCO_CANCELLED', updatedAt),
        )
      }
    }
  }

  let takeProfits = bracket.takeProfits

  if (input.afterStopFill && stopHoldsPool) {
    const trimmed = trimTakeProfitsToPool(orders, takeProfits, protectedBase, updatedAt)
    return {
      bracket: { ...bracket, takeProfits: trimmed.takeProfits, updatedAt },
      orders: trimmed.orders,
    }
  }

  for (const tp of takeProfits) {
    if (!tp.workingOrderId) continue
    const tpOrder = orders.find((order) => order.id === tp.workingOrderId)
    if (!tpOrder || tpOrder.status === 'CONDITIONAL' || tpOrder.status === 'FILLED') continue

    const working = workingLegQty(tp.activatedQty, tp.filledQty)
    if (moneyCmp(working, '0') <= 0) {
      const reason = tp.id === input.filledTakeProfitId ? 'FILLED' : 'OCO_CANCELLED'
      orders = replaceOrder(orders, tp.workingOrderId, closeExitOrder(tpOrder, reason, updatedAt))
      continue
    }

    if (moneyCmp(protectedBase, '0') <= 0) {
      takeProfits = takeProfits.map((row) =>
        row.id === tp.id ? bookOcoSupersededTpLeg(row, working) : row,
      )
      orders = replaceOrder(
        orders,
        tp.workingOrderId,
        closeExitOrder(
          tpOrder,
          tp.id === input.filledTakeProfitId ? 'FILLED' : 'OCO_CANCELLED',
          updatedAt,
        ),
      )
      continue
    }

    const displayQty = moneyMinNonNegative(working, protectedBase)
    orders = replaceOrder(orders, tp.workingOrderId, openTakeProfitOrder(tpOrder, displayQty))
  }

  return {
    bracket: { ...bracket, takeProfits, updatedAt },
    orders,
  }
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

  const current = withProtectionDefaults(bracket)
  const fillId = options?.fillId
  if (fillId && current.processedEntryFillIds.includes(fillId)) {
    return { bracket: current, orders }
  }

  const updatedAt = options?.updatedAt ?? current.updatedAt
  const eligibleAfterOpenTime = options?.activationCandleOpenTime ?? 0
  const filledBase = moneyAdd(current.filledBase, fillQty)
  const stopActivated = moneyAdd(current.stop.activatedQty, fillQty)
  const tpShares = splitProportionalAcrossTakeProfits(
    fillQty,
    current.takeProfits,
    current.plannedTotalBase,
  )

  const takeProfits = current.takeProfits.map((tp, index) => ({
    ...tp,
    activatedQty: moneyAdd(tp.activatedQty, tpShares[index] ?? '0'),
    activationLots: appendActivationLot(
      tp.activationLots ?? [],
      tpShares[index] ?? '0',
      eligibleAfterOpenTime,
    ),
  }))

  const stopBlock = {
    ...current.stop,
    activatedQty: stopActivated,
    activationLots: appendActivationLot(
      current.stop.activationLots ?? [],
      fillQty,
      eligibleAfterOpenTime,
    ),
  }

  const remainingBase = moneySub(filledBase, current.exitedBase)
  let nextOrders = orders
  const stopOrderId = stopBlock.workingOrderId
  if (stopOrderId && moneyCmp(remainingBase, '0') > 0) {
    const stopOrder = orders.find((order) => order.id === stopOrderId)
    if (stopOrder) {
      nextOrders = replaceOrder(nextOrders, stopOrderId, openStopOrder(stopOrder, remainingBase))
    }
  }

  for (const tp of takeProfits) {
    if (!tp.workingOrderId) continue
    const tpOrder = nextOrders.find((order) => order.id === tp.workingOrderId)
    if (!tpOrder) continue
    const working = workingLegQty(tp.activatedQty, tp.filledQty)
    if (moneyCmp(working, '0') <= 0) continue
    nextOrders = replaceOrder(nextOrders, tp.workingOrderId, openTakeProfitOrder(tpOrder, working))
  }

  const processedEntryFillIds = fillId
    ? [...current.processedEntryFillIds, fillId]
    : current.processedEntryFillIds

  const allocated: PaperBracket = {
    ...current,
    filledBase,
    processedFilledBase: filledBase,
    processedEntryFillIds,
    stop: stopBlock,
    takeProfits,
    updatedAt,
  }

  const cover = measureProtectionCover(allocated, nextOrders)
  const failureReason = cover.missingRequiredExit ? 'missing_working_exit_order' : null
  const synced = syncProtectionFields({
    bracket: { ...allocated, protectionFailureReason: current.protectionFailureReason },
    orders: nextOrders,
    updatedAt,
    failureReason,
  })

  return {
    bracket: {
      ...allocated,
      ...synced,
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

export type ApplyOcoAfterExitFillOptions = {
  fillId?: string
  takeProfitId?: string
  updatedAt?: string
}

export function applyOcoAfterExitFill(
  bracket: PaperBracket,
  orders: PaperOrder[],
  leg: 'STOP' | 'TAKE_PROFIT',
  fillQty: string,
  takeProfitIdOrOptions?: string | ApplyOcoAfterExitFillOptions,
): ApplyOcoAfterExitFillResult {
  if (!moneyIsPositive(fillQty)) {
    throw new Error('fill_qty_must_be_positive')
  }

  const options: ApplyOcoAfterExitFillOptions =
    typeof takeProfitIdOrOptions === 'string'
      ? { takeProfitId: takeProfitIdOrOptions }
      : (takeProfitIdOrOptions ?? {})
  const takeProfitId = options.takeProfitId

  const current = withProtectionDefaults(bracket)
  if (options.fillId && current.processedExitFillIds.includes(options.fillId)) {
    return { bracket: current, orders, appliedFillQty: '0' }
  }

  const updatedAt = options.updatedAt ?? current.updatedAt
  let appliedFillQty = clampExitFillQty(current.filledBase, current.exitedBase, fillQty)

  if (leg === 'TAKE_PROFIT') {
    const tpIndex = current.takeProfits.findIndex((tp) => tp.id === takeProfitId)
    if (tpIndex < 0) {
      throw new Error('take_profit_not_found')
    }
    const legWorking = workingLegQty(
      current.takeProfits[tpIndex].activatedQty,
      current.takeProfits[tpIndex].filledQty,
    )
    appliedFillQty = moneyMinNonNegative(appliedFillQty, legWorking)
  }

  if (!moneyIsPositive(appliedFillQty)) {
    return { bracket: current, orders, appliedFillQty: '0' }
  }

  const exitedBase = moneyAdd(current.exitedBase, appliedFillQty)
  const poolBase = moneySub(current.filledBase, exitedBase)
  const processedExitFillIds = options.fillId
    ? [...current.processedExitFillIds, options.fillId]
    : current.processedExitFillIds

  if (leg === 'TAKE_PROFIT') {
    const tpIndex = current.takeProfits.findIndex((tp) => tp.id === takeProfitId)
    const takeProfits = current.takeProfits.map((tp, index) =>
      index === tpIndex ? { ...tp, filledQty: moneyAdd(tp.filledQty, appliedFillQty) } : tp,
    )
    const nextBracket: PaperBracket = {
      ...current,
      exitedBase,
      processedExitFillIds,
      takeProfits,
      updatedAt,
    }
    const tpLegCompleted =
      moneyCmp(
        workingLegQty(takeProfits[tpIndex].activatedQty, takeProfits[tpIndex].filledQty),
        '0',
      ) <= 0
    const reconciled = reconcileOcoOrders({
      bracket: nextBracket,
      orders,
      protectedBase: poolBase,
      updatedAt,
      filledTakeProfitId: tpLegCompleted ? takeProfitId : undefined,
    })
    return {
      bracket: applySyncedProtection(reconciled.bracket, reconciled.orders, updatedAt),
      orders: reconciled.orders,
      appliedFillQty,
    }
  }

  const stopFilledQty = moneyAdd(current.stop.filledQty, appliedFillQty)
  const stopLegCompleted =
    moneyCmp(workingLegQty(current.stop.activatedQty, stopFilledQty), '0') <= 0 ||
    moneyCmp(poolBase, '0') <= 0

  const nextBracket: PaperBracket = {
    ...current,
    exitedBase,
    processedExitFillIds,
    stop: { ...current.stop, filledQty: stopFilledQty },
    updatedAt,
  }

  const reconciled = reconcileOcoOrders({
    bracket: nextBracket,
    orders,
    protectedBase: poolBase,
    updatedAt,
    stopLegCompleted,
    afterStopFill: true,
  })
  return {
    bracket: applySyncedProtection(reconciled.bracket, reconciled.orders, updatedAt),
    orders: reconciled.orders,
    appliedFillQty,
  }
}

function applySyncedProtection(
  bracket: PaperBracket,
  orders: PaperOrder[],
  updatedAt: string,
  failureReason?: string | null,
): PaperBracket {
  const current = withProtectionDefaults(bracket)
  const synced = syncProtectionFields({
    bracket: current,
    orders,
    updatedAt,
    failureReason,
  })
  // Keep bracket.status under existing place/cancel/lifecycle rules.
  // protectionStatus may be EXIT_COMPLETED while other entry orders remain OPEN.
  return {
    ...current,
    ...synced,
    updatedAt,
  }
}

/**
 * Absolute repair of working exit sizes from activated/filled accounting.
 * Never re-appends activation lots or re-bumps processed fill counters.
 */
export function reconcileBracketProtection(
  bracket: PaperBracket,
  orders: PaperOrder[],
  options?: { updatedAt?: string },
): ActivateBracketOnEntryFillResult {
  const current = withProtectionDefaults(bracket)
  const updatedAt = options?.updatedAt ?? current.updatedAt
  const remainingBase = moneySub(current.filledBase, current.exitedBase)
  let nextOrders = orders

  if (moneyCmp(remainingBase, '0') > 0) {
    const stopOrderId = current.stop.workingOrderId
    if (stopOrderId) {
      const stopOrder = nextOrders.find((order) => order.id === stopOrderId)
      if (stopOrder && (stopOrder.status === 'OPEN' || stopOrder.status === 'CONDITIONAL')) {
        const stopWorking = workingLegQty(current.stop.activatedQty, current.stop.filledQty)
        const qty = moneyMinNonNegative(stopWorking, remainingBase)
        if (moneyIsPositive(qty)) {
          nextOrders = replaceOrder(nextOrders, stopOrderId, openStopOrder(stopOrder, qty))
        }
      }
    }

    for (const tp of current.takeProfits) {
      if (!tp.workingOrderId) continue
      const tpOrder = nextOrders.find((order) => order.id === tp.workingOrderId)
      if (!tpOrder || (tpOrder.status !== 'OPEN' && tpOrder.status !== 'CONDITIONAL')) continue
      const working = workingLegQty(tp.activatedQty, tp.filledQty)
      const qty = moneyMinNonNegative(working, remainingBase)
      if (moneyIsPositive(qty)) {
        nextOrders = replaceOrder(nextOrders, tp.workingOrderId, openTakeProfitOrder(tpOrder, qty))
      }
    }
  }

  const cover = measureProtectionCover(current, nextOrders)
  let failureReason = current.protectionFailureReason
  if (moneyCmp(current.filledBase, current.processedFilledBase) > 0) {
    failureReason = failureReason ?? 'awaiting_protection_allocation'
  } else if (cover.missingRequiredExit && moneyIsPositive(cover.remainingBase)) {
    failureReason = 'missing_working_exit_order'
  } else if (!cover.missingRequiredExit && moneyCmp(cover.unprotectedBase, '0') <= 0) {
    failureReason = null
  }

  return {
    bracket: applySyncedProtection(current, nextOrders, updatedAt, failureReason),
    orders: nextOrders,
  }
}

export function afterCancelEntry(bracket: PaperBracket, cancelledOrderId: string): PaperBracket {
  const current = withProtectionDefaults(bracket)
  const remainingEntryIds = current.entryOrderIds.filter((id) => id !== cancelledOrderId)
  const remainingBase = moneySub(current.filledBase, current.exitedBase)
  const hasProtection = moneyIsPositive(remainingBase)
  const hasRemainingEntries = remainingEntryIds.length > 0

  let status: PaperBracketStatus = current.status
  if (hasProtection || hasRemainingEntries) {
    status = 'OPEN'
  } else {
    status = 'CANCELLED'
  }

  return {
    ...current,
    status,
    entryOrderIds: remainingEntryIds,
    stop: { ...current.stop },
    takeProfits: current.takeProfits.map((tp) => ({ ...tp })),
  }
}
