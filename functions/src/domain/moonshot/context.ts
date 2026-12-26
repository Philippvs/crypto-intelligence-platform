import { MoonshotError } from './errors'
import type { FigureSources } from './figures'
import type { MoonshotStore } from './store'

export type MoonshotContext = {
  store: MoonshotStore
  sources: FigureSources
  now: () => Date
}

const ADMIN_ROLE = 'admin'

/** Every change by a person goes through this check, in the app and in ChatGPT. */
export async function requireAdmin(ctx: MoonshotContext, userId: string): Promise<void> {
  if ((await ctx.store.getUserRole(userId)) !== ADMIN_ROLE) {
    throw new MoonshotError(
      'FORBIDDEN',
      'Your account may not change Moonshot Lab. It needs the role "admin".',
    )
  }
}
