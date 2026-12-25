import { resolvePlanStop } from './buildSpotOrderPlan'

export type StopBreachInput = {
  direction: 'long' | 'short'
  entryLow: number
  stop?: number | null
  /** Latest spot price, or null when unknown. */
  spot: number | null
}

/** True when spot already sits at or beyond the stop, so a new entry would stop out at once. */
export function isStopBreached({ direction, entryLow, stop, spot }: StopBreachInput): boolean {
  if (spot === null) return false
  if (direction === 'long') return spot <= resolvePlanStop(entryLow, stop).triggerPx
  return stop !== null && stop !== undefined && spot >= stop
}
