/** The lists of DefiLlama are large. Reading them once crashed the refresh in production. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { mcp } from './lib/index.js'
import { refreshMoonshotFigures } from './lib/moonshotFunctions.js'

/** Measured on 26 December 2026: 9,355 projects in 10 MB and 3,542 entries with fees in 7 MB. */
const SIZES = { projects: 9_355, projectsMb: 10, fees: 3_542, feesMb: 7 }
/** The lists grow, and a function needs room for its other work. */
const GROWTH = 1.2
const MAX_SHARE = 0.85

test('lists in their real size fit into the memory of the functions', () => {
  const script = fileURLToPath(new URL('./memory.child.js', import.meta.url))
  const sizes = Object.fromEntries(
    Object.entries(SIZES).map(([key, value]) => [key, Math.round(value * GROWTH)]),
  )
  const output = execFileSync(process.execPath, [script, JSON.stringify(sizes)], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const { peakMb, found, totals } = JSON.parse(output.trim().split('\n').at(-1))
  assert.equal(found, true)
  assert.ok(totals > 1000)
  for (const run of [mcp, refreshMoonshotFigures]) {
    const limit = run.__endpoint.availableMemoryMb * MAX_SHARE
    assert.ok(peakMb < limit, `needs ${peakMb} MB, the limit is ${limit} MB`)
  }
})
