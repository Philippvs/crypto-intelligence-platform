import {
  moneyAdd,
  moneyCmp,
  moneyDiv,
  moneyIsPositive,
  moneyIsZero,
  moneyMul,
  moneySub,
} from './money'
import type {
  PaperAccount,
  PaperPortfolioSnapshot,
  PaperPosition,
  PaperPositionCycle,
} from './schema'

export type PerformanceStats = {
  totalTrades: number
  winningTrades: number
  losingTrades: number
  winRate: string | null
  grossProfit: string
  grossLoss: string
  profitFactor: string | null
  averageWin: string | null
  averageLoss: string | null
  maximumDrawdown: string
  totalPnl: string
  totalReturnPercentage: string
  portfolioValue: string
  investedValue: string
  realizedPnl: string
  unrealizedPnl: string
  valuationStale: boolean
}

export function portfolioEquity(
  account: PaperAccount,
  positions: PaperPosition[],
): {
  investedValue: string
  portfolioValue: string
  realizedPnl: string
  unrealizedPnl: string
  valuationStale: boolean
} {
  let investedValue = '0'
  let realizedPnl = '0'
  let unrealizedPnl = '0'
  let valuationStale = false

  for (const position of positions) {
    if (position.valuationStale) valuationStale = true
    investedValue = moneyAdd(investedValue, position.marketValue)
    realizedPnl = moneyAdd(realizedPnl, position.realizedPnl)
    unrealizedPnl = moneyAdd(unrealizedPnl, position.unrealizedPnl)
  }

  const portfolioValue = moneyAdd(
    moneyAdd(account.availableCash, account.reservedCash),
    investedValue,
  )

  return { investedValue, portfolioValue, realizedPnl, unrealizedPnl, valuationStale }
}

export function updatePositionMark(
  position: PaperPosition,
  price: string | null,
  nowIso: string,
  feeRate: string,
): PaperPosition {
  if (price === null) {
    return {
      ...position,
      valuationStale: true,
      updatedAt: nowIso,
    }
  }

  const marketValue = moneyMul(position.quantity, price)
  // Unrealized includes estimated exit fee on full position.
  const exitFee = moneyMul(marketValue, feeRate)
  const costBasis = moneyMul(position.averageEntryPrice, position.quantity)
  const unrealizedPnl = moneyIsZero(position.quantity)
    ? '0'
    : moneySub(moneySub(marketValue, exitFee), costBasis)

  return {
    ...position,
    currentPrice: price,
    marketValue,
    unrealizedPnl,
    priceUpdatedAt: nowIso,
    valuationStale: false,
    updatedAt: nowIso,
  }
}

export function computeStats(input: {
  account: PaperAccount
  positions: PaperPosition[]
  closedCycles: PaperPositionCycle[]
  snapshots: PaperPortfolioSnapshot[]
}): PerformanceStats {
  const equity = portfolioEquity(input.account, input.positions)
  const totalPnl = moneySub(equity.portfolioValue, input.account.initialCapital)
  const totalReturnPercentage = moneyIsZero(input.account.initialCapital)
    ? '0'
    : moneyMul(moneyDiv(totalPnl, input.account.initialCapital), '100')

  const closed = input.closedCycles
  let winningTrades = 0
  let losingTrades = 0
  let grossProfit = '0'
  let grossLoss = '0'
  let winSum = '0'
  let lossSum = '0'

  for (const cycle of closed) {
    const cmp = moneyCmp(cycle.netPnl, '0')
    if (cmp > 0) {
      winningTrades += 1
      grossProfit = moneyAdd(grossProfit, cycle.netPnl)
      winSum = moneyAdd(winSum, cycle.netPnl)
    } else if (cmp < 0) {
      losingTrades += 1
      const abs = moneyMul(cycle.netPnl, '-1')
      grossLoss = moneyAdd(grossLoss, abs)
      lossSum = moneyAdd(lossSum, abs)
    }
    // break-even: neither win nor loss
  }

  const totalTrades = closed.length
  const decided = winningTrades + losingTrades
  const winRate =
    decided === 0 ? null : moneyMul(moneyDiv(String(winningTrades), String(decided)), '100')
  const profitFactor = moneyIsZero(grossLoss)
    ? moneyIsPositive(grossProfit)
      ? null
      : null
    : moneyDiv(grossProfit, grossLoss)
  const averageWin = winningTrades === 0 ? null : moneyDiv(winSum, String(winningTrades))
  const averageLoss = losingTrades === 0 ? null : moneyDiv(lossSum, String(losingTrades))

  return {
    totalTrades,
    winningTrades,
    losingTrades,
    winRate,
    grossProfit,
    grossLoss,
    profitFactor,
    averageWin,
    averageLoss,
    maximumDrawdown: maximumDrawdown(input.snapshots),
    totalPnl,
    totalReturnPercentage,
    portfolioValue: equity.portfolioValue,
    investedValue: equity.investedValue,
    realizedPnl: equity.realizedPnl,
    unrealizedPnl: equity.unrealizedPnl,
    valuationStale: equity.valuationStale,
  }
}

export function maximumDrawdown(snapshots: PaperPortfolioSnapshot[]): string {
  if (snapshots.length === 0) return '0'
  let peak = snapshots[0].portfolioValue
  let maxDd = '0'
  for (const snap of snapshots) {
    if (moneyCmp(snap.portfolioValue, peak) > 0) {
      peak = snap.portfolioValue
    }
    const dd = moneySub(peak, snap.portfolioValue)
    if (moneyCmp(dd, maxDd) > 0) maxDd = dd
  }
  return maxDd
}

export function buildSnapshot(input: {
  id: string
  refreshId: string | null
  timestamp: string
  account: PaperAccount
  positions: PaperPosition[]
}): PaperPortfolioSnapshot {
  const equity = portfolioEquity(input.account, input.positions)
  const totalPnl = moneySub(equity.portfolioValue, input.account.initialCapital)
  const totalReturnPercentage = moneyIsZero(input.account.initialCapital)
    ? '0'
    : moneyMul(moneyDiv(totalPnl, input.account.initialCapital), '100')

  return {
    id: input.id,
    refreshId: input.refreshId,
    timestamp: input.timestamp,
    cash: input.account.availableCash,
    reservedCash: input.account.reservedCash,
    investedValue: equity.investedValue,
    portfolioValue: equity.portfolioValue,
    realizedPnl: equity.realizedPnl,
    unrealizedPnl: equity.unrealizedPnl,
    totalPnl,
    totalReturnPercentage,
  }
}
