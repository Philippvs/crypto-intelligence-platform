/**
 * Replaces all Moonshot data in the LOCAL emulator with invented demo coins and prints their ids.
 * `--empty` only removes the data. `pnpm dev:local` runs it automatically.
 */
import { openMoonshotEmulator } from './lib/moonshot-emulator.mjs'

const { store, reset } = openMoonshotEmulator()
const { seedMoonshotDemo } = await import('../functions/moonshot.demo.js')

await reset()
const ids = process.argv.includes('--empty') ? {} : await seedMoonshotDemo(store)
console.log(JSON.stringify(ids))
