import type { ExchangeDocument } from './exchangeSchemas'
import type { PaperBracket } from './paperTradingSchemas'

function oldestPaperExchange(exchanges: readonly ExchangeDocument[]): ExchangeDocument | null {
  return (
    exchanges
      .filter((row) => row.venue === 'paper')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null
  )
}

/** The requested exchange, else the oldest Paper one, else any. */
export function pickExchange(
  exchanges: readonly ExchangeDocument[],
  requestedId: string | undefined,
): ExchangeDocument | null {
  return (
    exchanges.find((row) => row.id === requestedId) ??
    oldestPaperExchange(exchanges) ??
    exchanges[0] ??
    null
  )
}

/**
 * Orders or fills of one Paper exchange. Rows saved before exchanges were stored, or whose
 * exchange was deleted, belong to the oldest Paper exchange so they never disappear.
 */
export function filterByPaperExchange<
  Row extends { exchangeId?: string | undefined; bracketId?: string | undefined },
>(
  rows: readonly Row[],
  exchangeId: string,
  exchanges: readonly ExchangeDocument[],
  brackets: readonly Pick<PaperBracket, 'id' | 'exchangeId'>[],
): Row[] {
  const paperIds = new Set(exchanges.filter((row) => row.venue === 'paper').map((row) => row.id))
  const exchangeByBracket = new Map(brackets.map((row) => [row.id, row.exchangeId]))
  const fallbackId = oldestPaperExchange(exchanges)?.id

  return rows.filter((row) => {
    const savedId =
      row.exchangeId ??
      (row.bracketId !== undefined ? exchangeByBracket.get(row.bracketId) : undefined)
    const ownerId = savedId !== undefined && paperIds.has(savedId) ? savedId : fallbackId
    return ownerId === exchangeId
  })
}
