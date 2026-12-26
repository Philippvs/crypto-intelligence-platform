import assert from 'node:assert/strict'
import test from 'node:test'

import { chatgpt } from './lib/chatgpt/functions.js'
import { refreshMoonshotCoin, refreshMoonshotFigures } from './lib/moonshotFunctions.js'

test('functions that load figures have room for the project list of DefiLlama', () => {
  // Reading its 10 MB takes about 260 MB for a moment.
  for (const run of [refreshMoonshotCoin, refreshMoonshotFigures, chatgpt]) {
    assert.ok(run.__endpoint.availableMemoryMb >= 512)
  }
})
