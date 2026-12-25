import { randomUUID } from 'node:crypto'

import type { MoonshotContext } from './context'
import { createFirestoreMoonshotStore } from './store'

export function createMoonshotContext(): MoonshotContext {
  return {
    store: createFirestoreMoonshotStore(),
    now: () => new Date(),
    createId: () => randomUUID(),
  }
}
