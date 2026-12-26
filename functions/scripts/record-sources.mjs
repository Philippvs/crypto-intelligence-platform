/**
 * Records what the public sources really answer for some stored coins, for `moonshot.recorded.test.js`:
 *   npm --prefix functions run build
 *   node functions/scripts/record-sources.mjs <coins.json> <target.json> <coin id> …
 * `coins.json` is an array of documents from `moonshotCoins`. Only public figures are kept: no
 * notes, no marks and no keys. CoinMarketCap and GitHub are taken from the stored figures.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const lib = (path) => createRequire(import.meta.url)(`../lib/domain/${path}.js`)
const { createDefiLlamaClient } = lib('defillama/client')
const { createDefiLlamaService } = lib('defillama/service')
const { createDexScreenerClient } = lib('dexscreener/client')
const { createDexScreenerService } = lib('dexscreener/service')
const { createGeckoTerminalClient } = lib('geckoterminal/client')
const { createGeckoTerminalService } = lib('geckoterminal/service')
const { createGoPlusClient } = lib('goplus/client')
const { createGoPlusService } = lib('goplus/service')
const { createResilientFetch } = lib('market/resilientFetch')
const { loadFigures } = lib('moonshot/figures')

/** GeckoTerminal allows about 10 calls per minute. */
const PAUSE_MS = 7_000
/** Long enough for the month and the 90 days before. */
const CHART_DAYS = 150

const [coinsFile, target, ...ids] = process.argv.slice(2)
const coins = JSON.parse(readFileSync(coinsFile, 'utf8')).filter(({ id }) => ids.includes(id))
if (coins.length !== ids.length || ids.length === 0) throw new Error('Not every coin id was found')

const answers = {}
const load = createResilientFetch()
const recordingFetch = async (input, init) => {
  const response = await load(input, init)
  const body = await response.text()
  answers[String(input)] = { status: response.status, body }
  return new Response(body, { status: response.status })
}
const missing = { getMarket: async () => ({ coins: [] }) }
const sources = {
  dexScreener: createDexScreenerService({ client: createDexScreenerClient(recordingFetch) }),
  goPlus: createGoPlusService({ client: createGoPlusClient(recordingFetch) }),
  defiLlama: createDefiLlamaService({ client: createDefiLlamaClient(recordingFetch) }),
  geckoTerminal: createGeckoTerminalService({ client: createGeckoTerminalClient(recordingFetch) }),
  coinMarketCap: missing,
  gitHub: { getActivity: async () => Promise.reject(new Error('not recorded')) },
}
const recordedAt = new Date()
const kept = []
for (const [index, coin] of coins.entries()) {
  if (index > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
  const { id, name, chain, contractAddress, projectKeys, facts, productUrl, links } = coin
  const { otherAddresses = [], holderLabels = [] } = coin
  const { development, coinMarketCap = null } = coin.figures
  const token = { chain, contractAddress, projectKeys, otherAddresses, holderLabels }
  const { figures } = await loadFigures(sources, token, null, recordedAt)
  if (
    figures.problems.some(
      (problem) => /failed|could not/.test(problem) && !/cannot check/.test(problem),
    )
  ) {
    console.error(name, figures.problems)
  }
  kept.push({
    ...{ id, name, chain, contractAddress, projectKeys, github: links.github ?? null },
    ...{ otherAddresses, holderLabels, facts, productUrl, development, coinMarketCap },
  })
}
await sources.defiLlama.listGrowing({})

/* The lists are large: keep only what belongs to these coins or could be mixed up with them. */
const comparable = (text) => String(text ?? '').toLowerCase()
const wanted = kept.flatMap(({ name, contractAddress, otherAddresses }) => [
  comparable(name).split(/[ .]/)[0],
  ...[contractAddress, ...otherAddresses.map((other) => other.contractAddress)].map((address) =>
    comparable(address).replace(/^0x0*/, ''),
  ),
])
const isWanted = (entry) =>
  wanted.some(
    (part) => comparable(entry.name).startsWith(part) || comparable(entry.address).includes(part),
  )
const pick = (entry, fields) =>
  Object.fromEntries(fields.flatMap((key) => (entry[key] == null ? [] : [[key, entry[key]]])))
const PROJECT = ['id', 'name', 'slug', 'symbol', 'address', 'category', 'chains', 'parentProtocol']
PROJECT.push('tvl', 'change_1d', 'change_7d', 'mcap', 'gecko_id', 'url')
const FEES = ['defillamaId', 'name', 'slug', 'protocolType', 'category', 'parentProtocol']
FEES.push('doublecounted', 'total7d', 'total30d', 'total60dto30d', 'monthlyAverage1y')
const TOTALS = ['name', 'total24h', 'total7d', 'total30d', 'total1y']

const pathOf = (url) => new URL(url).pathname
const bodyOf = (path) => {
  const [, answer] = Object.entries(answers).find(([url]) => pathOf(url) === path)
  return JSON.parse(answer.body)
}
const projects = bodyOf('/protocols')
const parents = new Set(projects.filter(isWanted).map(({ parentProtocol }) => parentProtocol))
parents.delete(undefined)
parents.delete(null)
const keptProjects = projects.filter(
  (entry) => isWanted(entry) || parents.has(entry.parentProtocol ?? ''),
)
const slugs = new Set(keptProjects.map(({ slug }) => slug))
const trimmed = Object.fromEntries(
  Object.entries(answers).map(([url, { status, body }]) => {
    const path = pathOf(url)
    const parse = () => JSON.parse(body)
    if (path === '/protocols')
      return [url, { status, body: keptProjects.map((p) => pick(p, PROJECT)) }]
    if (path === '/overview/fees') {
      const entries = parse().protocols.filter(({ slug }) => slugs.has(slug))
      return [url, { status, body: { protocols: entries.map((entry) => pick(entry, FEES)) } }]
    }
    if (path === '/lite/protocols2') {
      const entries = parse().parentProtocols.filter(({ id }) => parents.has(id))
      return [
        url,
        { status, body: { parentProtocols: entries.map((p) => pick(p, ['id', ...PROJECT])) } },
      ]
    }
    if (path.startsWith('/summary/') && status === 200) {
      const summary = parse()
      const totalDataChart = (summary.totalDataChart ?? []).slice(-CHART_DAYS)
      return [url, { status, body: { ...pick(summary, TOTALS), totalDataChart } }]
    }
    let json
    try {
      json = parse()
    } catch {
      json = body
    }
    return [url, { status, body: json }]
  }),
)
writeFileSync(
  target,
  JSON.stringify({ recordedAt: recordedAt.toISOString(), coins: kept, answers: trimmed }),
)
console.log(`${kept.length} coins, ${Object.keys(trimmed).length} answers`)
