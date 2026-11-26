import assert from 'node:assert/strict'
import test from 'node:test'

import {
  assertTradeSetupGeometry,
  deriveCompleteness,
  parseTradeSetupInput,
} from './lib/domain/tradeSetups/schema.js'
import { createTradeSetupService } from './lib/domain/tradeSetups/service.js'

const baseSetup = {
  asset: 'btc',
  direction: 'long',
  entryLow: 57010,
  entryHigh: 60755,
  stop: 57000,
  targets: [66000, 69700],
  confidence: 'medium',
  sourceChannel: 'Signals Channel MCO',
  sourceMessageIds: ['msg1'],
  sourceMessageAt: '2026-11-23T17:00:00.000Z',
  analyzedAt: '2026-11-23T21:00:00.000Z',
}

test('parseTradeSetupInput normalizes and deriveCompleteness', () => {
  const parsed = parseTradeSetupInput(baseSetup)
  assert.equal(parsed.direction, 'long')
  assert.equal(deriveCompleteness(parsed), 'complete')
  assert.equal(deriveCompleteness({ stop: null, targets: [] }), 'incomplete')
})

test('assertTradeSetupGeometry allows stop on entryLow for long', () => {
  assert.doesNotThrow(() =>
    assertTradeSetupGeometry(parseTradeSetupInput({ ...baseSetup, stop: 57010 })),
  )
})

test('assertTradeSetupGeometry rejects long stop above entryLow', () => {
  assert.throws(() =>
    assertTradeSetupGeometry(parseTradeSetupInput({ ...baseSetup, stop: 61000 })),
  )
})

test('parseTradeSetupInput coerces numeric sourceMessageIds', () => {
  const parsed = parseTradeSetupInput({ ...baseSetup, sourceMessageIds: [42, 'abc'] })
  assert.deepEqual(parsed.sourceMessageIds, ['42', 'abc'])
})

test('saveTradeSetups creates then updates with revision archive', async () => {
  const store = new Map()
  const revisions = []
  const service = createTradeSetupService({
    now: () => new Date('2026-11-23T21:00:00.000Z'),
    createId: () => 'setup-1',
    repository: {
      async getById(id) {
        return store.get(id) ?? null
      },
      async list() {
        return [...store.values()]
      },
      async create(document) {
        store.set(document.id, document)
        return document
      },
      async updateWithRevision({ next, previous, revisedAt }) {
        revisions.push({ previousRevision: previous.revision, revisedAt })
        store.set(next.id, next)
        return next
      },
    },
  })

  const created = await service.saveTradeSetups([baseSetup])
  assert.equal(created.saved.length, 1)
  assert.equal(created.saved[0].id, 'setup-1')
  assert.equal(created.saved[0].asset, 'BTC')
  assert.equal(created.saved[0].revision, 1)

  const updated = await service.saveTradeSetups([
    { ...baseSetup, id: 'setup-1', entryLow: 56000, stop: 55500 },
  ])
  assert.equal(updated.saved[0].revision, 2)
  assert.equal(updated.saved[0].entryLow, 56000)
  assert.equal(revisions.length, 1)
  assert.equal(revisions[0].previousRevision, 1)
})

test('saveTradeSetups allows incomplete missing stop', async () => {
  const store = new Map()
  const service = createTradeSetupService({
    createId: () => 'setup-2',
    repository: {
      async getById() {
        return null
      },
      async list() {
        return []
      },
      async create(document) {
        store.set(document.id, document)
        return document
      },
      async updateWithRevision({ next }) {
        return next
      },
    },
  })
  const { stop: _stop, ...withoutStop } = baseSetup
  const result = await service.saveTradeSetups([{ ...withoutStop, targets: [66000] }])
  assert.equal(result.saved[0].completeness, 'incomplete')
})

test('saveTradeSetups creates with client-provided unknown id', async () => {
  const store = new Map()
  const service = createTradeSetupService({
    repository: {
      async getById(id) {
        return store.get(id) ?? null
      },
      async list() {
        return [...store.values()]
      },
      async create(document) {
        store.set(document.id, document)
        return document
      },
      async updateWithRevision({ next }) {
        store.set(next.id, next)
        return next
      },
    },
  })
  const result = await service.saveTradeSetups([{ ...baseSetup, id: 'btc-long-1' }])
  assert.equal(result.saved[0].id, 'btc-long-1')
  assert.equal(result.saved[0].revision, 1)
})

test('listTradeSetups defaults to ACTIVE and TRIGGERED', async () => {
  const service = createTradeSetupService({
    repository: {
      async getById() {
        return null
      },
      async list({ statuses }) {
        assert.deepEqual(statuses, ['ACTIVE', 'TRIGGERED'])
        return []
      },
      async create(document) {
        return document
      },
      async updateWithRevision({ next }) {
        return next
      },
    },
  })
  await service.listTradeSetups({})
})
