import type { PaperOrder } from './schema'
import { moneyAdd, moneyCmp, moneyIsPositive, moneyIsZero, moneyMin, moneySub } from './money'

export type PaperBracketProtectionStatus =
  | 'NOT_FILLED'
  | 'AWAITING_PROTECTION'
  | 'PROTECTION_PENDING'
  | 'PROTECTED'
  | 'PARTIALLY_PROTECTED'
  | 'PROTECTION_FAILED'
  | 'EXIT_PARTIALLY_FILLED'
  | 'EXIT_COMPLETED'
  | 'UNPROTECTED'

export type ProtectionFailureRecord = {
  reason: string
  at: string
  remainingBase: string
}

/** Minimal bracket slice needed for cover + status (avoids circular import with brackets). */
export type ProtectionBracketView = {
  filledBase: string
  exitedBase: string
  processedFilledBase: string
  protectionFailureReason: string | null
  stop: {
    activatedQty: string
    filledQty: string
    workingOrderId: string | null
  }
  takeProfits: Array<{
    activatedQty: string
    filledQty: string
    workingOrderId: string | null
  }>
}

export type ProtectionCover = {
  remainingBase: string
  slCover: string
  tpCover: string
  protectedBase: string
  unprotectedBase: string
  missingRequiredExit: boolean
}

function workingLegQty(activatedQty: string, filledQty: string): string {
  const working = moneySub(activatedQty, filledQty)
  return moneyCmp(working, '0') > 0 ? working : '0'
}

function findOrder(orders: PaperOrder[], id: string | null): PaperOrder | undefined {
  if (!id) return undefined
  return orders.find((order) => order.id === id)
}

function isWorkingExitStatus(status: PaperOrder['status']): boolean {
  return status === 'OPEN'
}

/**
 * protectedBase = remaining inventory covered by BOTH sides of the shared OCO pool.
 * Never SL quantity + TP quantity.
 */
export function measureProtectionCover(
  bracket: ProtectionBracketView,
  orders: PaperOrder[],
): ProtectionCover {
  const remainingBase =
    moneyCmp(moneySub(bracket.filledBase, bracket.exitedBase), '0') > 0
      ? moneySub(bracket.filledBase, bracket.exitedBase)
      : '0'

  if (moneyIsZero(remainingBase)) {
    return {
      remainingBase: '0',
      slCover: '0',
      tpCover: '0',
      protectedBase: '0',
      unprotectedBase: '0',
      missingRequiredExit: false,
    }
  }

  const stopOrder = findOrder(orders, bracket.stop.workingOrderId)
  let missingRequiredExit = false
  let slCover = '0'
  if (!stopOrder || !isWorkingExitStatus(stopOrder.status)) {
    missingRequiredExit = true
  } else {
    const expected = workingLegQty(bracket.stop.activatedQty, bracket.stop.filledQty)
    const orderQty = stopOrder.quantity
    slCover = moneyMin(moneyMin(expected, orderQty), remainingBase)
  }

  let tpCover = '0'
  if (bracket.takeProfits.length === 0) {
    // No TP legs in plan: SL-only cover is enough for the TP side of the invariant.
    tpCover = remainingBase
  } else {
    let sum = '0'
    for (const tp of bracket.takeProfits) {
      const tpOrder = findOrder(orders, tp.workingOrderId)
      if (!tpOrder || !isWorkingExitStatus(tpOrder.status)) {
        missingRequiredExit = true
        continue
      }
      const expected = workingLegQty(tp.activatedQty, tp.filledQty)
      const orderQty = tpOrder.quantity
      sum = moneyAdd(sum, moneyMin(expected, orderQty))
    }
    tpCover = moneyMin(sum, remainingBase)
  }

  const protectedBase = moneyMin(slCover, tpCover)
  const unprotectedBase =
    moneyCmp(moneySub(remainingBase, protectedBase), '0') > 0
      ? moneySub(remainingBase, protectedBase)
      : '0'

  return {
    remainingBase,
    slCover,
    tpCover,
    protectedBase,
    unprotectedBase,
    missingRequiredExit,
  }
}

export type DeriveProtectionStatusOptions = {
  unresolvedFailureReason?: string | null
  /** When true, EXIT_COMPLETED still wins over historical failures. */
  hadFailureHistory?: boolean
  cover?: ProtectionCover
}

export function deriveProtectionStatus(
  bracket: ProtectionBracketView,
  orders: PaperOrder[],
  options: DeriveProtectionStatusOptions = {},
): PaperBracketProtectionStatus {
  const cover = options.cover ?? measureProtectionCover(bracket, orders)
  const unresolved =
    options.unresolvedFailureReason !== undefined
      ? options.unresolvedFailureReason
      : bracket.protectionFailureReason

  if (moneyIsPositive(bracket.filledBase) && moneyIsZero(cover.remainingBase)) {
    return 'EXIT_COMPLETED'
  }

  if (moneyIsPositive(cover.remainingBase) && unresolved) {
    return 'PROTECTION_FAILED'
  }

  if (
    moneyIsPositive(bracket.exitedBase) &&
    moneyIsPositive(cover.remainingBase) &&
    moneyIsZero(cover.unprotectedBase) &&
    !unresolved
  ) {
    return 'EXIT_PARTIALLY_FILLED'
  }

  if (
    moneyIsPositive(cover.remainingBase) &&
    moneyIsZero(cover.protectedBase) &&
    moneyCmp(bracket.processedFilledBase, bracket.filledBase) >= 0 &&
    moneyIsPositive(bracket.filledBase)
  ) {
    return 'UNPROTECTED'
  }

  if (
    moneyIsPositive(cover.remainingBase) &&
    moneyIsPositive(cover.protectedBase) &&
    moneyCmp(cover.protectedBase, cover.remainingBase) < 0
  ) {
    return 'PARTIALLY_PROTECTED'
  }

  if (
    moneyIsPositive(cover.remainingBase) &&
    moneyIsZero(cover.unprotectedBase) &&
    !unresolved &&
    !cover.missingRequiredExit
  ) {
    return 'PROTECTED'
  }

  if (moneyCmp(bracket.filledBase, bracket.processedFilledBase) > 0) {
    return 'AWAITING_PROTECTION'
  }

  if (moneyIsPositive(cover.remainingBase) && cover.missingRequiredExit) {
    return 'PROTECTION_PENDING'
  }

  if (moneyIsZero(bracket.filledBase)) {
    return 'NOT_FILLED'
  }

  return 'UNPROTECTED'
}

export type SyncProtectionFieldsInput = {
  bracket: ProtectionBracketView & {
    protectedBase?: string
    unprotectedBase?: string
    protectionStatus?: PaperBracketProtectionStatus
    protectionFailureReason: string | null
    protectionFailureHistory?: ProtectionFailureRecord[]
  }
  orders: PaperOrder[]
  updatedAt: string
  /** When set, records/clears the current unresolved failure. */
  failureReason?: string | null
}

export type SyncedProtectionFields = {
  protectedBase: string
  unprotectedBase: string
  protectionStatus: PaperBracketProtectionStatus
  protectionFailureReason: string | null
  protectionFailureHistory: ProtectionFailureRecord[]
}

export function syncProtectionFields(input: SyncProtectionFieldsInput): SyncedProtectionFields {
  const cover = measureProtectionCover(input.bracket, input.orders)
  let failureReason =
    input.failureReason !== undefined ? input.failureReason : input.bracket.protectionFailureReason

  if (moneyIsZero(cover.remainingBase)) {
    failureReason = null
  } else if (cover.missingRequiredExit && !failureReason) {
    failureReason = 'missing_working_exit_order'
  } else if (!cover.missingRequiredExit && moneyIsZero(cover.unprotectedBase)) {
    failureReason = null
  }

  const history = [...(input.bracket.protectionFailureHistory ?? [])]
  if (
    failureReason &&
    failureReason !== input.bracket.protectionFailureReason &&
    moneyIsPositive(cover.remainingBase)
  ) {
    history.push({
      reason: failureReason,
      at: input.updatedAt,
      remainingBase: cover.remainingBase,
    })
  }

  const protectionStatus = deriveProtectionStatus(input.bracket, input.orders, {
    unresolvedFailureReason: failureReason,
    cover,
  })

  return {
    protectedBase: cover.protectedBase,
    unprotectedBase: cover.unprotectedBase,
    protectionStatus,
    protectionFailureReason: failureReason,
    protectionFailureHistory: history,
  }
}
