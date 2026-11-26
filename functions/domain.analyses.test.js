import assert from 'node:assert/strict'
import test from 'node:test'

import { createAnalysisService } from './lib/domain/analyses/service.js'
import { parseAnalysisInput } from './lib/domain/analyses/schema.js'

const validInput = {
  asset: 'xrp',
  analyst: {
    name: 'More Crypto',
    sourceType: 'youtube_channel',
    channelId: 'UCngIhBkikUe6e7tZTjpKK7Q',
  },
  sourceVideoIds: ['abc123'],
  analyzedAt: '2026-11-22T20:00:00.000Z',
  marketBias: 'bullish',
  summary: 'Short summary',
  thesis: 'Longer thesis',
  priceZones: [{ kind: 'support', low: 0.795, high: 0.86 }],
  scenarios: [
    {
      direction: 'bullish',
      title: 'Breakout',
      description: 'Price holds support',
      conditions: ['volume rises'],
    },
  ],
  conditions: ['BTC stable'],
  invalidationLevels: [{ low: 0.4, note: 'Weekly close' }],
  comparison: null,
}

test('parseAnalysisInput accepts low/high price ranges', () => {
  const parsed = parseAnalysisInput(validInput)
  assert.equal(parsed.asset, 'xrp')
  assert.equal(parsed.priceZones[0].low, 0.795)
  assert.equal(parsed.priceZones[0].high, 0.86)
  assert.ok(parsed.priceZones[0].id.length > 0)
})

test('parseAnalysisInput accepts legacy price/priceMax', () => {
  const parsed = parseAnalysisInput({
    ...validInput,
    priceZones: [{ id: 's1', kind: 'support', price: 0.5, priceMax: 0.55 }],
  })
  assert.equal(parsed.priceZones[0].low, 0.5)
  assert.equal(parsed.priceZones[0].high, 0.55)
})

test('parseAnalysisInput accepts loose comparison with only narrative', () => {
  const parsed = parseAnalysisInput({
    ...validInput,
    comparison: {
      narrative: 'Supports unchanged; resistance slightly lower.',
    },
  })
  assert.equal(parsed.comparison?.narrative.includes('Supports'), true)
  assert.deepEqual(parsed.comparison?.previousAnalysisIds, [])
})

test('parseAnalysisInput rejects empty summary', () => {
  assert.throws(() => parseAnalysisInput({ ...validInput, summary: '' }))
})

test('parseAnalysisInput accepts horizon short/long/mixed', () => {
  const parsed = parseAnalysisInput({
    ...validInput,
    horizon: {
      kind: 'mixed',
      reason: '30m resistance next to a long-term model floor.',
    },
    priceZones: [{ kind: 'resistance', low: 90000, high: 92000, timeframe: '30m' }],
  })
  assert.equal(parsed.horizon?.kind, 'mixed')
  assert.equal(parsed.priceZones[0].timeframe, '30m')
})

test('parseAnalysisInput omits missing timeframe (Firestore-safe)', () => {
  const parsed = parseAnalysisInput({
    ...validInput,
    priceZones: [{ kind: 'support', low: 24400, high: 44400, label: 'C-wave zone' }],
  })
  assert.equal('timeframe' in parsed.priceZones[0], false)
  assert.equal(parsed.priceZones[0].label, 'C-wave zone')
})

test('parseAnalysisInput accepts horizon.reason up to 2000 chars', () => {
  const reason = 'x'.repeat(1500)
  const parsed = parseAnalysisInput({
    ...validInput,
    horizon: { kind: 'long_term', reason },
  })
  assert.equal(parsed.horizon?.reason.length, 1500)
})

test('stripUndefinedDeep drops undefined nested fields', async () => {
  const { stripUndefinedDeep } = await import('./lib/domain/analyses/repository.js')
  const cleaned = stripUndefinedDeep({
    a: 1,
    b: undefined,
    nested: { c: 'ok', d: undefined },
    list: [{ e: 2, f: undefined }],
  })
  assert.deepEqual(cleaned, { a: 1, nested: { c: 'ok' }, list: [{ e: 2 }] })
})


test('saveAnalysis appends schemaVersion 2 and fills comparedAt', async () => {
  const created = []
  const service = createAnalysisService({
    now: () => new Date('2026-11-22T21:00:00.000Z'),
    createId: () => 'analysis-1',
    repository: {
      async create(document) {
        if (created.some((item) => item.id === document.id)) {
          throw new Error('duplicate')
        }
        created.push(document)
        return document
      },
      async getById(id) {
        return created.find((item) => item.id === id) ?? null
      },
      async listByAsset() {
        return created
      },
    },
  })

  const saved = await service.saveAnalysis({
    ...validInput,
    comparison: { narrative: 'First real analysis vs smoke test.' },
  })
  assert.equal(saved.id, 'analysis-1')
  assert.equal(saved.asset, 'XRP')
  assert.equal(saved.schemaVersion, 2)
  assert.equal(saved.createdBy, 'grok_mcp')
  assert.equal(saved.comparison?.comparedAt, '2026-11-22T21:00:00.000Z')
  assert.equal(created.length, 1)
})

test('listAnalyses normalizes asset symbol', async () => {
  const service = createAnalysisService({
    repository: {
      async create(document) {
        return document
      },
      async getById() {
        return null
      },
      async listByAsset(asset, limit) {
        assert.equal(asset, 'XRP')
        assert.equal(limit, 5)
        return []
      },
    },
  })
  const listed = await service.listAnalyses({ asset: ' xrp ', limit: 5 })
  assert.deepEqual(listed, [])
})
