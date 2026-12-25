/**
 * Replaces all Moonshot data in the LOCAL emulator with invented demo projects.
 * Needs running emulators and the demo user (`pnpm seed`). `pnpm dev:local` runs it automatically.
 */
import { openMoonshotEmulator } from './lib/moonshot-emulator.mjs'

const { ctx, reset, userIdOf } = openMoonshotEmulator()
const { seedMoonshotDemo } = await import('../functions/moonshot.demo.js')

const userId = await userIdOf('demo@example.com')
await reset()
const ids = await seedMoonshotDemo({ store: ctx.store, createId: ctx.createId, userId })
console.log(`[seed] Moonshot Lab: ${Object.keys(ids).length} demo projects`)
