import assert from 'node:assert/strict'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import { createMcpServer } from './lib/mcp/server.js'

export const ADMIN = 'user-admin'
export const VISITOR = 'user-visitor'
export const ACME = '0x1111111111111111111111111111111111111111'
export const OTHER = '0x2222222222222222222222222222222222222222'
export const COPY = '0x4444444444444444444444444444444444444444'

const clone = (value) => JSON.parse(JSON.stringify(value))

/** Same promises as the Firestore store: changes one after the other, notes never overwritten. */
export function createMemoryStore(roles = { [ADMIN]: 'admin', [VISITOR]: 'user' }) {
  const coins = new Map()
  const notes = new Map()
  const searches = new Map()
  const scores = new Map()
  const outcomes = new Map()
  let outcomeSummary = null
  let dataCheck = null
  let queue = Promise.resolve()
  return {
    /** Only for tests: the stored history. */
    scores: () => [...scores.values()],
    async getUserRole(id) {
      return roles[id] ?? null
    },
    async getCoin(id) {
      return coins.has(id) ? clone(coins.get(id)) : null
    },
    async listCoins() {
      return [...coins.values()].map(clone)
    },
    changeCoin(id, projectKeys, change) {
      const run = queue.then(() => {
        const sameProject = [...coins.values()].filter(
          (coin) => coin.id !== id && coin.projectKeys.some((key) => projectKeys.includes(key)),
        )
        const current = coins.has(id) ? clone(coins.get(id)) : null
        const { coin, note, score, result } = change(current, sameProject.map(clone))
        if (note !== undefined) {
          assert.ok(!notes.has(note.id), `${note.id} already exists`)
          notes.set(note.id, clone(note))
        }
        if (score !== undefined) scores.set(score.id, clone(score))
        if (coin !== undefined) coins.set(id, clone(coin))
        return clone(result)
      })
      queue = run.catch(() => {})
      return run
    },
    async listNotes(coinId) {
      return [...notes.values()]
        .filter((note) => note.coinId === coinId)
        .sort((a, b) => b.version - a.version)
        .map(clone)
    },
    async getDataCheck() {
      return clone(dataCheck)
    },
    async saveDataCheck(check) {
      dataCheck = clone(check)
    },
    async listOutcomes() {
      return [...outcomes.values()].map(clone)
    },
    async saveOutcome(outcome) {
      outcomes.set(outcome.id, clone(outcome))
    },
    async saveOutcomeSummary(summary) {
      outcomeSummary = clone(summary)
    },
    /** Only for tests. */
    outcomeSummary: () => clone(outcomeSummary),
    async saveSearch(search) {
      searches.set(search.id, clone(search))
    },
    async listSearches(limit) {
      return [...searches.values()]
        .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))
        .slice(0, limit)
        .map(clone)
    },
  }
}

/**
 * Answers of all sources without any network. `tokens` maps a contract
 * address to its figures; `failing` names sources that throw.
 */
export function createFakeSources(tokens, now = () => new Date(), repositories = REPOSITORIES) {
  const failing = new Set()
  const tokenOf = (source, address) => {
    if (failing.has(source)) throw new Error('status 429')
    return tokens[address]
  }
  const asOf = () => now().toISOString()
  return {
    failing,
    dexScreener: {
      async getTokenMarket({ chain, contractAddress }) {
        const token = tokenOf('dexScreener', contractAddress)
        const base = {
          source: 'DEX Screener',
          asOf: asOf(),
          poolsMayBeMissing: false,
          poolAddresses: token?.poolAddresses ?? [],
        }
        if (token === undefined) return { ...base, found: false, token: null }
        const { name, symbol, market } = token
        const url = `https://dexscreener.com/${chain}/${contractAddress}`
        return {
          ...base,
          found: true,
          token: { chain, contractAddress, name, symbol, url, ...market },
        }
      },
    },
    goPlus: {
      async checkToken({ contractAddress }) {
        const security = tokenOf('goPlus', contractAddress)?.security
        const base = { source: 'Powered by GoPlus Security', asOf: asOf(), isPartial: false }
        return { ...base, found: security !== undefined, token: security ?? null }
      },
    },
    defiLlama: {
      feeTotals: [],
      async getCoinGeckoId(slug) {
        const token = Object.values(tokens).find((other) => other.usage?.slug === slug)
        return token?.usage.coinGeckoId ?? null
      },
      async listFeeTotals() {
        return this.feeTotals
      },
      async getProtocol({ contractAddress, name }) {
        const token =
          name === undefined
            ? tokenOf('defiLlama', contractAddress)
            : Object.values(tokens).find((other) => other.usage?.name === name)
        const usage = token?.usage
        const base = { source: 'DefiLlama', asOf: asOf(), otherMatches: [] }
        return {
          ...base,
          found: usage !== undefined,
          protocol: usage === undefined ? null : { failedMetrics: [], ...usage },
        }
      },
    },
    coinMarketCap: {
      calls: [],
      async getMarket({ contractAddress }) {
        this.calls.push(contractAddress)
        const coin = tokenOf('coinMarketCap', contractAddress)?.coinMarketCap
        return { found: coin !== undefined, coins: coin === undefined ? [] : [coin] }
      },
    },
    geckoTerminal: {
      async getTokenProfile({ contractAddress }) {
        const coinGeckoId = tokenOf('geckoTerminal', contractAddress)?.coinGeckoId ?? null
        return { source: 'GeckoTerminal', asOf: asOf(), token: { coinGeckoId } }
      },
      async getTokenTrading({ contractAddress }) {
        const trading = tokenOf('geckoTerminal', contractAddress)?.trading ?? null
        return { source: 'GeckoTerminal', asOf: asOf(), trading }
      },
    },
    gitHub: {
      calls: [],
      async getActivity({ url }) {
        this.calls.push(url)
        if (failing.has('gitHub')) throw new Error('limit is used up')
        return { source: 'GitHub', asOf: asOf(), ...repositories[url] }
      },
    },
  }
}

export const ACME_CODE = 'https://github.com/acme/prover'
const NO_CODE = { account: null, repository: null }

/** Answers of GitHub by link. */
export const REPOSITORIES = {
  [ACME_CODE]: {
    account: { website: 'acme-proofs.example', x: null },
    repository: {
      url: ACME_CODE,
      website: null,
      isFork: false,
      commits90d: 100,
      contributors: 10,
      latestRelease: { name: 'v2', publishedAt: '2026-12-20T00:00:00.000Z' },
    },
  },
  'https://github.com/nobody/secret': NO_CODE,
}

export const CLEAN_SECURITY = {
  critical: [],
  warnings: [],
  unknownChecks: [],
  buyTaxPercent: 0,
  sellTaxPercent: 0,
  holderCount: 2059,
  topHoldersPercent: 42.5,
  topHolders: [
    { address: '0xa1', percent: 30, isContract: true, isLocked: null, isPool: false },
    { address: '0xa2', percent: 8.5, isContract: false, isLocked: true, isPool: false },
    { address: '0xa3', percent: 4, isContract: true, isLocked: false, isPool: true },
  ],
  creatorPercent: 0.2,
}

export function testTokens() {
  return {
    [ACME]: {
      name: 'Acme Proofs',
      symbol: 'ACME',
      market: {
        priceUsd: 0.51,
        marketCapUsd: 21_950_000,
        fdvUsd: 25_000_000,
        liquidityUsd: 3_640_000,
        volume24hUsd: 324_000,
      },
      security: CLEAN_SECURITY,
      usage: {
        url: 'https://defillama.com/protocol/acme',
        tvlUsd: 67_000,
        tvlChange7dPercent: 18.9,
        fees: { last7dUsd: 350_000, last30dUsd: 1_420_000 },
        revenue: null,
        holdersRevenue: { last30dUsd: 400_000 },
      },
      trading: { priceUsd: 0.52, uniqueTraders24h: 180, circulatingPercent: 88 },
    },
    [OTHER]: {
      name: 'Other Coin',
      symbol: 'OTHR',
      market: {
        priceUsd: 0.02,
        marketCapUsd: null,
        fdvUsd: 15_400_000,
        liquidityUsd: 90_000,
        volume24hUsd: null,
      },
      security: undefined,
      usage: undefined,
    },
  }
}

export function createTestContext(store = createMemoryStore(), tokens = testTokens()) {
  const clock = { now: new Date('2026-12-26T08:00:00.000Z') }
  const now = () => new Date(clock.now)
  const sources = createFakeSources(tokens, now)
  return {
    tokens,
    sources,
    advance(ms) {
      clock.now = new Date(clock.now.getTime() + ms)
    },
    ctx: { store, sources, now },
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
      return JSON.parse(result.content[0].text)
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

export function coinInput(overrides = {}) {
  return {
    chain: 'base',
    contractAddress: ACME,
    description: 'Verifies AI inference with zero-knowledge proofs.',
    thesis: 'Paid usage grows every month while the valuation is still low.',
    mainRisk: 'One customer pays most of the fees',
    links: { website: 'https://www.acme-proofs.example/', x: 'https://x.com/AcmeProofs' },
    sources: [{ title: 'Documentation', url: 'https://docs.acme-proofs.example/' }],
    facts: { fees30dUsd: null, revenue30dUsd: null, activeUsers30d: null, maxSupply: null },
    productUrl: 'https://app.acme-proofs.example/',
    otherAddresses: [],
    holderLabels: [],
    ...overrides,
  }
}

export const otherCoinInput = (overrides = {}) =>
  coinInput({
    contractAddress: OTHER,
    links: { website: 'https://other-coin.example' },
    // No source of the server knows its usage.
    facts: {
      ...coinInput().facts,
      activeUsers30d: { value: 600, source: 'https://other-coin.example/stats' },
    },
    ...overrides,
  })

export const searchInput = (overrides = {}) => ({
  summary: 'Checked 40 projects on DefiLlama and saved one.',
  rejected: [
    {
      code: 'NO_PRODUCT',
      reason: 'The site only shows a picture.',
      url: 'https://copy.example',
      tokens: [{ name: 'Copy Coin', chain: 'base', contractAddress: COPY }],
    },
  ],
  sourcesFailed: ['Dune'],
  openCandidates: [],
  ...overrides,
})
