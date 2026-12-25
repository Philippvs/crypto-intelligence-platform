import assert from 'node:assert/strict'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import { createMcpServer } from './lib/mcp/server.js'

export const ADMIN = 'user-admin'
export const VISITOR = 'user-visitor'
export const EVM_ADDRESS = '0x1111111111111111111111111111111111111111'

/** Memory store with the Firestore rules that matter: reads before writes, atomic commits. */
export function createMemoryStore(roles = { [ADMIN]: 'admin', [VISITOR]: 'user' }) {
  const collections = new Map()
  let queue = Promise.resolve()
  const rows = (name) => {
    if (!collections.has(name)) collections.set(name, new Map())
    return collections.get(name)
  }
  const clone = (value) => JSON.parse(JSON.stringify(value))
  const reader = {
    async get(name, id) {
      const found = rows(name).get(id)
      return found === undefined ? null : clone(found)
    },
    async list(name, where = {}) {
      return [...rows(name).values()]
        .filter((row) => Object.entries(where).every(([key, value]) => row[key] === value))
        .map(clone)
    },
  }
  return {
    ...reader,
    async getUserRole(id) {
      return roles[id] ?? null
    },
    runTransaction(work) {
      const run = queue.then(async () => {
        const writes = []
        const guard =
          (read) =>
          (...args) => {
            assert.equal(writes.length, 0, 'Firestore needs all reads before the first write')
            return read(...args)
          }
        const result = await work({
          get: guard(reader.get),
          list: guard(reader.list),
          create(name, doc) {
            assert.ok(!rows(name).has(doc.id), `${name}/${doc.id} already exists`)
            writes.push([name, clone(doc)])
          },
          set(name, doc) {
            writes.push([name, clone(doc)])
          },
        })
        for (const [name, doc] of writes) rows(name).set(doc.id, doc)
        return result
      })
      queue = run.catch(() => {})
      return run
    },
  }
}

export function createTestContext(store = createMemoryStore()) {
  const clock = { now: new Date('2026-12-25T08:00:00.000Z') }
  let counter = 0
  return {
    clock,
    advance(ms) {
      clock.now = new Date(clock.now.getTime() + ms)
    },
    ctx: {
      store,
      now: () => new Date(clock.now),
      createId: () => `id-${(counter += 1)}`,
    },
  }
}

/** Calls tools exactly like Grok does: through the MCP protocol with schema validation. */
export async function connectMcp(ctx) {
  const server = createMcpServer({ moonshot: ctx })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'moonshot-test', version: '0.0.0' })
  await server.connect(serverTransport)
  await client.connect(clientTransport)
  const raw = (name, args = {}) => client.callTool({ name, arguments: args })
  return {
    client,
    async call(name, args) {
      const result = await raw(name, args)
      assert.ok(!result.isError, `${name}: ${result.content[0]?.text}`)
      return result.structuredContent
    },
    async callError(name, args) {
      const result = await raw(name, args)
      assert.equal(result.isError, true, `${name} should have failed`)
      return result.content[0].text
    },
    async close() {
      await client.close()
      await server.close()
    },
  }
}

export const CATEGORIES = [
  'TECHNOLOGY',
  'TEAM',
  'PRODUCT',
  'ADOPTION',
  'TOKENOMICS',
  'MARKET',
  'DEVELOPERS',
  'COMPETITION',
  'VALUATION',
  'SECURITY',
]

const NOW = '2026-12-25T07:30:00Z'

export function projectInput(runId, overrides = {}) {
  return {
    runId,
    name: 'Acme Proofs',
    description: 'Verifies AI inference with zero-knowledge proofs.',
    website: 'https://www.acme-proofs.example/',
    githubUrl: 'https://github.com/acme-proofs/prover',
    narratives: ['Verifiable AI'],
    chains: ['Base'],
    projectPhase: 'EARLY_TRADABLE',
    ...overrides,
  }
}

export function sourceInput(runId, projectId, overrides = {}) {
  return {
    runId,
    projectId,
    type: 'ON_CHAIN',
    url: 'https://basescan.org/token/0x1111111111111111111111111111111111111111',
    retrievedAt: NOW,
    evidenceStatus: 'VERIFIED',
    dataReference: 'Pool liquidity 2,000,000 USD',
    ...overrides,
  }
}

export function rate(score, ...evidenceIds) {
  return { score, reasoning: 'Based on the linked evidence.', evidenceIds }
}

export function fullRatings(evidenceId, value = 70) {
  const all = (names, score) =>
    Object.fromEntries(names.map((name) => [name, rate(score, evidenceId)]))
  return {
    investment: all(
      [
        'technology',
        'team',
        'product',
        'adoption',
        'developerActivity',
        'market',
        'tokenomics',
        'competition',
        'valuation',
        'earlyOpportunity',
      ],
      value,
    ),
    trading: all(
      [
        'momentum',
        'volume',
        'liquidity',
        'marketStructure',
        'socialMomentum',
        'catalysts',
        'holderDistribution',
        'executionRisk',
      ],
      value,
    ),
    risk: all(
      [
        'security',
        'liquidity',
        'holderConcentration',
        'tokenDilution',
        'teamTransparency',
        'regulatory',
        'volatility',
      ],
      100 - value,
    ),
  }
}

export function discoveryEnd(runId, overrides = {}, report = {}) {
  return {
    runId,
    sourcesQueried: ['github', 'dex-screener'],
    sourcesFailed: [],
    sourcesUnavailable: ['discord'],
    noSignificantChange: false,
    report: {
      executiveSummary: 'One new project.',
      narratives: [],
      changedProjects: [],
      topInvestmentCandidates: [],
      topTradingCandidates: [],
      watchlistCandidates: [],
      criticalRisks: [],
      missingData: [],
      ...report,
    },
    ...overrides,
  }
}

/** One discovered, sourced and scored project in a RUNNING discovery run. */
/** A project without a tradable token, as earlier runs could still add them. */
export async function addUntradableProject(mcp, input) {
  const { projectId } = await mcp.call('upsert_moonshot_project', {
    ...input,
    projectPhase: 'NEWLY_LAUNCHED',
  })
  await mcp.call('upsert_moonshot_project', { ...input, projectId })
  return projectId
}

export async function discoverProject(mcp, overrides = {}) {
  const { runId } = await mcp.call('start_moonshot_discovery_run', {})
  const { projectId } = await mcp.call('upsert_moonshot_project', projectInput(runId, overrides))
  const { source } = await mcp.call('save_moonshot_source', sourceInput(runId, projectId))
  const { tokenId } = await mcp.call('upsert_moonshot_token', {
    runId,
    projectId,
    chain: 'base',
    contractAddress: EVM_ADDRESS,
    symbol: 'ACME',
    launchStatus: 'TRADABLE',
    market: {
      asOf: NOW,
      sourceIds: [source.id],
      liquidityUsd: 2_000_000,
      volume24hUsd: 500_000,
      marketCap: 12_000_000,
    },
  })
  const { observation } = await mcp.call('save_moonshot_observation', {
    runId,
    projectId,
    kind: 'LIQUIDITY',
    statement: 'The main pool holds 2,000,000 USD.',
    classification: 'FACT',
    sentiment: 'POSITIVE',
    sourceIds: [source.id],
    observedAt: NOW,
  })
  await mcp.call('save_moonshot_score', { runId, projectId, ...fullRatings(observation.id) })
  return { runId, projectId, tokenId, sourceId: source.id, observationId: observation.id }
}

/** Research from start to report; the caller decides how it ends. */
export async function researchProject(mcp, projectId, options = {}) {
  const { categories = CATEGORIES, outcome = 'PROPOSE_INVESTMENT' } = options
  const { runId } = await mcp.call('start_moonshot_research', { projectId })
  const { source } = await mcp.call('save_moonshot_source', sourceInput(runId, projectId))
  let findingId = ''
  for (const category of categories) {
    const { finding } = await mcp.call('save_moonshot_research_finding', {
      runId,
      category,
      statement: `Checked ${category}.`,
      classification: 'FACT',
      sentiment: 'NEUTRAL',
      confidence: 0.8,
      sourceIds: [source.id],
    })
    findingId = finding.id
  }
  await mcp.call('save_moonshot_score', { runId, projectId, ...fullRatings(findingId, 75) })
  await mcp.call('save_moonshot_research_report', {
    runId,
    investmentThesis: 'Proof demand grows with AI usage.',
    riskSummary: 'Token unlocks in March.',
    opportunities: ['First mover'],
    risks: ['Unlocks'],
    openQuestions: [],
    verdicts: {
      goodProject: 'YES',
      goodToken: 'UNKNOWN',
      goodEntryPrice: 'YES',
      goodTradingOpportunity: 'NO',
      sufficientLiquidity: 'YES',
      acceptableRisk: 'YES',
    },
    outcome,
    outcomeReason: 'See the findings.',
  })
  return { runId }
}

export function researchEnd(runId, overrides = {}) {
  return {
    runId,
    sourcesQueried: ['github'],
    sourcesFailed: [],
    missingInformation: [],
    ...overrides,
  }
}

export function proposalInput(runId, tokenId, overrides = {}) {
  return {
    runId,
    tokenId,
    thesis: 'Proof demand grows with AI usage.',
    horizon: 'LONG_TERM',
    positionSizePct: 2,
    budgetUsd: 1000,
    rationale: 'Small first position.',
    opportunities: ['First mover'],
    risks: ['Unlocks'],
    invalidationConditions: ['Usage falls for two months'],
    ...overrides,
  }
}

export const silentDispatcher = {
  notify: async () => ({ status: 'NOT_CONFIGURED', detail: 'test' }),
}
