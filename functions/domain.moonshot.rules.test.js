import assert from 'node:assert/strict'
import test from 'node:test'

import { normalizeChain, normalizeContractAddress } from './lib/domain/moonshot/chains.js'
import { createGrokWebhookDispatcher } from './lib/domain/moonshot/dispatch.js'
import { assertEvidence } from './lib/domain/moonshot/evidence.js'
import { contentId, identityKeyOfUrl, tokenIdOf } from './lib/domain/moonshot/identity.js'
import { checkLiquidity } from './lib/domain/moonshot/proposals.js'
import { calculateScore, SCORE_WEIGHTS } from './lib/domain/moonshot/scoring.js'
import {
  assertProjectTransition,
  assertProposalTransition,
  assertRunTransition,
} from './lib/domain/moonshot/stateMachines.js'

const code = (expected) => (error) => error.code === expected

test('chains: aliases map to one id, unknown chains need other:', () => {
  assert.equal(normalizeChain(' BNB Chain '), 'bsc')
  assert.equal(normalizeChain('ETH'), 'ethereum')
  assert.equal(normalizeChain('other:New L1'), 'other:new-l1')
  assert.equal(normalizeChain('other:solana'), 'solana')
  assert.throws(() => normalizeChain('constructor'), code('VALIDATION'))
  assert.throws(() => normalizeChain('newchain'), /other:<name>/)
})

test('addresses: valid ones are normalized per chain', () => {
  const mixed = '0xAbCdEf1111111111111111111111111111111111'
  assert.equal(normalizeContractAddress('base', mixed).address, mixed.toLowerCase())
  const usdcOnSolana = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
  assert.equal(normalizeContractAddress('solana', usdcOnSolana).address, usdcOnSolana)
  assert.equal(
    normalizeContractAddress('tron', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t').check,
    'FORMAT_VALID',
  )
  assert.equal(normalizeContractAddress('sui', '0x2::sui::SUI').check, 'FORMAT_VALID')
  assert.equal(
    normalizeContractAddress('injective', 'peggy0xdAC17F958D2ee523a2206206994597C13D831ec7').check,
    'FORMAT_VALID',
  )
  assert.equal(normalizeContractAddress('other:new-l1', 'abc123').check, 'FORMAT_UNKNOWN')
})

test('addresses: wrong ones are rejected', () => {
  const wrong = [
    ['ethereum', '0x123'],
    ['ethereum', `0x${'0'.repeat(40)}`],
    ['ethereum', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'],
    ['solana', '0x1111111111111111111111111111111111111111'],
    ['solana', 'EPjFWdd5'],
    ['tron', 'T123'],
  ]
  for (const [chain, address] of wrong) {
    assert.throws(
      () => normalizeContractAddress(chain, address),
      code('VALIDATION'),
      `${chain} ${address}`,
    )
  }
})

test('identity: links identify a project independent of spelling', () => {
  assert.equal(identityKeyOfUrl('https://www.Acme.example/about'), 'web:acme.example')
  assert.equal(identityKeyOfUrl('https://github.com/Acme/Prover.git'), 'github:acme/prover')
  assert.equal(identityKeyOfUrl('https://twitter.com/Acme'), identityKeyOfUrl('https://x.com/acme'))
})

test('identity: projects on a shared host stay apart', () => {
  assert.notEqual(identityKeyOfUrl('https://linktr.ee/a'), identityKeyOfUrl('https://linktr.ee/b'))
  assert.throws(() => identityKeyOfUrl('https://linktr.ee/'), code('VALIDATION'))
  assert.throws(() => identityKeyOfUrl('javascript:alert(1)'), code('VALIDATION'))
})

test('identity: tokens differ by chain, records by content', () => {
  assert.notEqual(tokenIdOf('base', '0x1'), tokenIdOf('ethereum', '0x1'))
  assert.equal(contentId('x', { a: 1, b: 2 }), contentId('x', { b: 2, a: 1, c: undefined }))
  assert.notEqual(contentId('x', { a: 1 }), contentId('x', { a: 2 }))
})

test('state machines reject invalid changes', () => {
  assertProjectTransition('PENDING_REVIEW', 'RESEARCH')
  assertRunTransition('RUNNING', 'PARTIAL')
  assertProposalTransition('PENDING_APPROVAL', 'APPROVED')
  assert.throws(() => assertProjectTransition('DISCOVERED', 'HIGH_PRIORITY'), code('INVALID_STATE'))
  assert.throws(() => assertRunTransition('COMPLETED', 'RUNNING'), code('INVALID_STATE'))
  assert.throws(() => assertRunTransition('PENDING', 'COMPLETED'), code('INVALID_STATE'))
  assert.throws(() => assertProposalTransition('EXPIRED', 'APPROVED'), code('INVALID_STATE'))
})

test('evidence: a statement cannot claim more than its sources', () => {
  const reported = [{ evidenceStatus: 'PROJECT_REPORTED' }]
  assert.throws(() => assertEvidence('FACT', reported), /VERIFIED/)
  assert.throws(() => assertEvidence('PROJECT_CLAIM', []), code('VALIDATION'))
  assertEvidence('PROJECT_CLAIM', reported)
  assertEvidence('HYPOTHESIS', [])
})

const evidence = (type, evidenceStatus, classification = 'FACT', topic = 'OTHER') => ({
  topic,
  hasMetric: false,
  classification,
  sources: [{ type, evidenceStatus }],
})
const rating = (score, ...evidenceIds) => ({ score, reasoning: 'r', evidenceIds })
const none = { investment: {}, trading: {}, risk: {} }

test('score weights add up to 1', () => {
  for (const weights of Object.values(SCORE_WEIGHTS)) {
    const sum = Object.values(weights).reduce((total, weight) => total + weight, 0)
    assert.ok(Math.abs(sum - 1) < 1e-9)
  }
})

test('score: weighted mean over known dimensions, coverage kept apart', () => {
  const result = calculateScore(
    {
      ...none,
      trading: {
        momentum: rating(80, 'e'),
        volume: rating(60, 'e'),
        liquidity: rating(40, 'e'),
      },
    },
    new Map([['e', evidence('ON_CHAIN', 'VERIFIED')]]),
  )
  // (80*0.15 + 60*0.15 + 40*0.2) / 0.5
  assert.equal(result.trading.score, 58)
  assert.equal(result.trading.coverage, 0.5)
  assert.equal(result.investment.score, null)
  assert.equal(result.evidenceConfidence, 17, 'missing ratings count as no confidence')
  assert.equal(result.dataCoverage, 0.17)
})

test('score: too little data gives no total instead of a guess', () => {
  const result = calculateScore(
    { ...none, investment: { technology: rating(95, 'e') } },
    new Map([['e', evidence('GITHUB', 'VERIFIED')]]),
  )
  assert.equal(result.investment.score, null)
  assert.equal(result.investment.dimensions.team.score, null)
})

test('score: social media alone cannot carry an investment score', () => {
  const all = Object.fromEntries(
    Object.keys(SCORE_WEIGHTS.investment).map((name) => [name, rating(95, 'hype')]),
  )
  const hype = calculateScore(
    { ...none, investment: all },
    new Map([['hype', evidence('SOCIAL', 'UNVERIFIED', 'INTERPRETATION')]]),
  )
  assert.equal(hype.investment.score, 40)
  assert.equal(hype.investment.dimensions.product.cappedFrom, 95)
  assert.equal(hype.evidenceConfidence, 5)
})

test('score: contradicted evidence lowers the confidence', () => {
  const contradicted = {
    topic: 'OTHER',
    hasMetric: false,
    classification: 'FACT',
    sources: [
      { type: 'NEWS', evidenceStatus: 'VERIFIED' },
      { type: 'ON_CHAIN', evidenceStatus: 'CONTRADICTED' },
    ],
  }
  const result = calculateScore(
    {
      ...none,
      risk: Object.fromEntries(
        Object.keys(SCORE_WEIGHTS.risk).map((name) => [name, rating(50, 'e')]),
      ),
    },
    new Map([['e', contradicted]]),
  )
  // 0.2 for every risk rating, and nothing for the two families without data
  assert.equal(result.evidenceConfidence, 7)
})

test('score: investors do not prove a team and a launch does not prove adoption', () => {
  const rate = (name, item) =>
    calculateScore(
      { ...none, investment: { [name]: rating(80, 'e') } },
      new Map([['e', { ...evidence('NEWS', 'VERIFIED'), ...item }]]),
    ).investment.dimensions[name]
  const investors = rate('team', { topic: 'INVESTORS' })
  assert.equal(investors.score, null)
  assert.equal(investors.droppedFrom, 80)
  assert.match(investors.reasoning, /^Not counted: needs evidence about the people/)
  assert.equal(rate('team', { topic: 'TEAM' }).score, 80)

  assert.equal(rate('adoption', { topic: 'ONCHAIN_ACTIVITY' }).score, null)
  assert.equal(rate('adoption', { topic: 'INVESTORS', hasMetric: true }).score, null)
  assert.equal(rate('adoption', { topic: 'ONCHAIN_ACTIVITY', hasMetric: true }).score, 80)
  assert.equal(rate('adoption', { topic: 'ADOPTION' }).score, 80)
})

test('liquidity check compares budget, liquidity, volume and age', () => {
  const now = new Date('2026-12-25T08:00:00Z')
  const market = (fields) => ({ asOf: '2026-12-25T07:00:00.000Z', sourceIds: [], ...fields })
  const status = (fields, budget = 1000) => checkLiquidity(market(fields), budget, now).status
  assert.equal(status({ liquidityUsd: 1_000_000, volume24hUsd: 100_000 }), 'PASS')
  assert.equal(status({ liquidityUsd: 50_000, volume24hUsd: 100_000 }), 'WARN')
  assert.equal(status({ liquidityUsd: 10_000, volume24hUsd: 100_000 }), 'FAIL')
  assert.equal(status({ liquidityUsd: 0 }), 'FAIL')
  assert.equal(status({}), 'UNKNOWN')
  assert.equal(checkLiquidity(undefined, 1000, now).status, 'UNKNOWN')
  const old = { liquidityUsd: 1_000_000, volume24hUsd: 100_000, asOf: '2026-12-20T07:00:00.000Z' }
  assert.equal(status(old), 'UNKNOWN')
})

const config = { url: 'https://hooks.example/routine', key: 'secret-key' }
const run = { id: 'res_1', projectId: 'prj_1' }

test('webhook: sends the key as header and reports acceptance only', async () => {
  const requests = []
  const dispatcher = createGrokWebhookDispatcher({
    ...config,
    fetchImpl: async (url, init) => {
      requests.push({ url, init })
      return new Response('', { status: 200 })
    },
  })
  assert.equal((await dispatcher.notify(run)).status, 'ACCEPTED')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].init.headers.Authorization, 'Bearer secret-key')
  assert.deepEqual(JSON.parse(requests[0].init.body), {
    event: 'moonshot.research.approved',
    researchRunId: 'res_1',
    projectId: 'prj_1',
  })
})

test('webhook: retries server errors once, not client errors, and never leaks the key', async () => {
  const attempt = async (respond) => {
    let calls = 0
    const dispatcher = createGrokWebhookDispatcher({
      ...config,
      fetchImpl: async () => {
        calls += 1
        return respond()
      },
    })
    return { result: await dispatcher.notify(run), calls: () => calls }
  }
  const down = await attempt(() => new Response('', { status: 503 }))
  assert.equal(down.result.status, 'FAILED')
  assert.equal(down.calls(), 2)
  const denied = await attempt(() => new Response('', { status: 401 }))
  assert.equal(denied.calls(), 1)
  const offline = await attempt(() => {
    throw new Error(`connect failed ${config.url} ${config.key}`)
  })
  assert.equal(offline.result.status, 'FAILED')
  assert.doesNotMatch(offline.result.detail, /secret-key|hooks\.example/)
})

test('webhook: without configuration nothing is sent', async () => {
  for (const missing of [
    { url: '', key: '' },
    { url: 'none', key: 'none' },
    { url: 'http://x', key: 'k' },
  ]) {
    const dispatcher = createGrokWebhookDispatcher({
      ...missing,
      fetchImpl: async () => assert.fail('must not send'),
    })
    assert.equal((await dispatcher.notify(run)).status, 'NOT_CONFIGURED')
  }
})
