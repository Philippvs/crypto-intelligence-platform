import type { Actor, MoonshotActivity } from './model'
import type { MoonshotStore, MoonshotTransaction } from './store'

export type MoonshotContext = {
  store: MoonshotStore
  now: () => Date
  createId: () => string
}

export const GROK: Actor = { type: 'agent', id: 'grok_mcp' }

export function recordActivity(
  tx: MoonshotTransaction,
  ctx: MoonshotContext,
  entry: Omit<MoonshotActivity, 'id' | 'at'>,
): void {
  tx.create('moonshotActivity', { ...entry, id: ctx.createId(), at: ctx.now().toISOString() })
}
