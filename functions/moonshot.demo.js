/** Invented demo coins for the local emulator. Written through the real domain, without network. */
import { finishSearch, markCoin, saveCoin, saveNote } from './lib/domain/moonshot/coins.js'
import { CLEAN_SECURITY, createFakeSources } from './moonshot.testkit.js'

const address = (digit) => `0x${digit.repeat(40)}`
const PAWS = 'So11111111111111111111111111111111111111112'
const hoursAgo = (hours) => new Date(Date.now() - hours * 3_600_000)

const NO_FACTS = { fees30dUsd: null, revenue30dUsd: null, activeUsers30d: null }
const HARBOR_CODE = 'https://github.com/harbor-yield/pools'
const REPOSITORIES = {
  [HARBOR_CODE]: {
    account: { website: 'https://harbor-yield.example', x: null },
    repository: {
      url: HARBOR_CODE,
      website: null,
      isFork: false,
      commits90d: 64,
      contributors: 9,
      latestRelease: { name: 'v3.1', publishedAt: hoursAgo(24 * 40).toISOString() },
    },
  },
}

const COINS = [
  {
    segment: 'MID_CAP',
    hours: 20,
    chain: 'ethereum',
    contractAddress: address('f'),
    token: {
      name: 'Meridian Rail',
      symbol: 'MRDN',
      market: {
        priceUsd: 2.14,
        marketCapUsd: 312_000_000,
        fdvUsd: 428_000_000,
        liquidityUsd: 6_800_000,
        volume24hUsd: 9_400_000,
      },
      security: { ...CLEAN_SECURITY, holderCount: 48_200 },
      usage: {
        url: 'https://defillama.com',
        tvlUsd: 240_000_000,
        tvlChange7dPercent: 1.8,
        fees: {
          last7dUsd: 900_000,
          last30dUsd: 3_600_000,
          averageMonthBeforeUsd: 3_100_000,
          activeDays: 700,
        },
        revenue: { last30dUsd: 2_400_000 },
        holdersRevenue: { last30dUsd: 1_200_000 },
      },
      trading: { uniqueTraders24h: 940, circulatingPercent: 72.9 },
    },
    description: 'Moves stablecoins between banks and blockchains for a small fee.',
    thesis: 'Users pay 3.6 million USD fees in 30 days, and a third of it goes to token holders.',
    mainRisk: 'Two large customers pay most of the fees',
    productUrl: 'https://app.meridian-rail.example',
    facts: NO_FACTS,
  },
  {
    hours: 30,
    chain: 'ethereum',
    contractAddress: address('a'),
    token: {
      name: 'Harbor Yield',
      symbol: 'HRBR',
      market: {
        priceUsd: 0.184,
        marketCapUsd: 13_100_000,
        fdvUsd: 41_000_000,
        liquidityUsd: 2_350_000,
        volume24hUsd: 910_000,
      },
      security: { ...CLEAN_SECURITY, holderCount: 6240, topHoldersPercent: 48.1 },
      usage: {
        url: 'https://defillama.com',
        tvlUsd: 59_200_000,
        tvlChange7dPercent: 4.2,
        fees: {
          last7dUsd: 700_000,
          last30dUsd: 3_700_000,
          averageMonthBeforeUsd: 4_100_000,
          activeDays: 400,
        },
        revenue: { last30dUsd: 348_000 },
        holdersRevenue: { last30dUsd: 296_000 },
      },
      trading: { uniqueTraders24h: 620, circulatingPercent: 32 },
    },
    description: 'Lending pools that pay a part of their fees to token holders.',
    thesis:
      'Users pay 3.7 million USD fees in 30 days while the coin is valued at 13 million. A part of the revenue goes to holders, which few projects of this size do.',
    mainRisk: 'Fees fell by 10 % in one month',
    facts: NO_FACTS,
    productUrl: 'https://app.harbor-yield.example',
    github: HARBOR_CODE,
    note: '2026-12-26: Fees come mostly from one Bitcoin pool.\nSource: https://defillama.com\n\nOpen question: What happens when the reward program ends in March?',
    mark: 'FAVORITE',
  },
  {
    hours: 6,
    chain: 'base',
    contractAddress: address('b'),
    token: {
      name: 'Quietmail',
      symbol: 'QUIET',
      market: {
        priceUsd: 0.0231,
        marketCapUsd: 5_900_000,
        fdvUsd: 8_400_000,
        liquidityUsd: 412_000,
        volume24hUsd: 138_000,
      },
      security: {
        ...CLEAN_SECURITY,
        holderCount: 1810,
        topHoldersPercent: 61.7,
        warnings: [{ check: 'is_mintable', meaning: 'New tokens can be created.' }],
      },
      usage: undefined,
      trading: { uniqueTraders24h: 140, circulatingPercent: 70.2 },
    },
    description: 'Encrypted messages between wallets, paid per message.',
    thesis: 'Paid messages doubled in two months and the team ships every week.',
    mainRisk: 'Everything depends on a single developer',
    productUrl: 'https://app.quietmail.example',
    facts: {
      ...NO_FACTS,
      activeUsers30d: { value: 4100, source: 'https://quietmail.example/stats' },
    },
  },
  {
    hours: 80,
    chain: 'robinhood',
    contractAddress: address('c'),
    token: {
      name: 'Gridlane',
      symbol: 'GRID',
      market: {
        priceUsd: 1.42,
        marketCapUsd: null,
        fdvUsd: 28_000_000,
        liquidityUsd: 96_000,
        volume24hUsd: 18_500,
      },
      security: {
        ...CLEAN_SECURITY,
        holderCount: 402,
        topHoldersPercent: 88.4,
        sellTaxPercent: 4,
        critical: [{ check: 'hidden_owner', meaning: 'A hidden owner can control the contract.' }],
      },
      usage: undefined,
    },
    description: 'Rents out unused charging stations and settles the payments on-chain.',
    thesis: 'First paying cities, but the contract needs an explanation by the team.',
    mainRisk: 'A hidden owner can control the contract',
    productUrl: 'https://app.gridlane.example',
    facts: NO_FACTS,
  },
  {
    hours: 120,
    chain: 'solana',
    contractAddress: PAWS,
    token: {
      name: 'Copy Paws',
      symbol: 'PAWS',
      market: {
        priceUsd: 0.0000042,
        marketCapUsd: 420_000,
        fdvUsd: 420_000,
        liquidityUsd: 31_000,
        volume24hUsd: 2_100,
      },
      security: undefined,
      usage: undefined,
    },
    description: 'A meme coin without a product.',
    thesis: 'Short wave of attention on social media.',
    mainRisk: 'No product and hardly any liquidity',
    productUrl: 'https://copy-paws.example',
    facts: NO_FACTS,
    mark: 'HIDDEN',
  },
]

/** Only a strong coin gets into the list. Each one starts like this and can get weaker later. */
const STRONG = {
  market: { marketCapUsd: 20_000_000, fdvUsd: 20_000_000, liquidityUsd: 1_000_000 },
  security: CLEAN_SECURITY,
  usage: {
    url: 'https://defillama.com',
    fees: { last30dUsd: 1_000_000 },
    holdersRevenue: { last30dUsd: 300_000 },
  },
}

/** Returns the ids by symbol. */
export async function seedMoonshotDemo(store) {
  const tokens = Object.fromEntries(
    COINS.map(({ contractAddress, token }) => [contractAddress, token]),
  )
  const ids = {}
  for (const { hours, token, note, mark, github, ...research } of COINS) {
    const now = () => hoursAgo(hours)
    const ctx = { store, now, sources: createFakeSources(tokens, now, REPOSITORIES) }
    const site = `https://${token.name.toLowerCase().replace(' ', '-')}.example`
    const input = {
      segment: 'SMALL_CAP',
      productUrl: null,
      otherAddresses: [],
      holderLabels: [],
      ...research,
      links: {
        website: site,
        x: `https://x.com/${token.symbol.toLowerCase()}_demo`,
        ...(github === undefined ? {} : { github }),
      },
      sources: [{ title: `${token.name} documentation`, url: `${site}/docs` }],
    }
    if (input.segment === 'SMALL_CAP') {
      const strong = { [input.contractAddress]: { ...token, ...STRONG } }
      const { coin } = await saveCoin({ ...ctx, sources: createFakeSources(strong, now) }, input)
      // Otherwise the figures of the strong start would stay where the real ones are unknown.
      await store.changeCoin(coin.id, [], (stored) => ({
        coin: { ...stored, figures: { ...stored.figures, usage: null, security: null } },
        result: null,
      }))
    }
    const { coin } = await saveCoin(ctx, input)
    ids[token.symbol] = coin.id
    if (note !== undefined) {
      const first = { coinId: coin.id, text: note.split('\n')[0], baseVersion: 0 }
      await saveNote(ctx, 'chatgpt', first)
      await saveNote(ctx, 'app', { coinId: coin.id, text: note, baseVersion: 1 })
    }
    if (mark !== undefined) await markCoin(ctx, { coinId: coin.id, mark })
  }
  await store.saveDataCheck({
    checkedAt: hoursAgo(1).toISOString(),
    coins: COINS.length,
    warnings: [
      {
        code: 'USAGE_NOT_FOUND',
        coinId: ids.QUIET,
        coinName: 'Quietmail',
        detail: 'DefiLlama shows 25,000 USD fees in 30 days, but the coin has none.',
        firstSeenAt: hoursAgo(7).toISOString(),
      },
    ],
  })
  const result = (days, count, medianPercent, againstBitcoinPercent, doubled, halved) => ({
    ...{ days, count, medianPercent, againstBitcoinPercent, doubled, halved },
  })
  const noResult = (days) => result(days, 0, null, null, 0, 0)
  const waiting = (group) => ({ group, tracked: 1, results: [noResult(30), noResult(90)] })
  await store.saveOutcomeSummary({
    updatedAt: hoursAgo(2).toISOString(),
    segments: [
      {
        segment: 'SMALL_CAP',
        firstStartedAt: hoursAgo(24 * 40).toISOString(),
        groups: [
          {
            group: 'VALIDATED',
            tracked: 4,
            results: [result(30, 3, 8.4, 2.1, 0, 0), noResult(90)],
          },
          {
            group: 'WATCHLIST',
            tracked: 9,
            results: [result(30, 6, -12, -17.3, 0, 1), noResult(90)],
          },
          {
            group: 'NOT_LISTED',
            tracked: 48,
            results: [result(30, 31, -21.5, -26, 1, 6), noResult(90)],
          },
        ],
      },
      {
        segment: 'MID_CAP',
        firstStartedAt: hoursAgo(20).toISOString(),
        groups: ['VALIDATED', 'WATCHLIST', 'NOT_LISTED'].map(waiting),
      },
    ],
  })
  await finishSearch(
    { store, now: () => hoursAgo(4) },
    {
      segment: 'MID_CAP',
      summary: 'Checked 17 larger projects. Meridian Rail is new.',
      rejected: [],
      sourcesFailed: [],
      openCandidates: [],
    },
  )
  await finishSearch(
    { store, now: () => hoursAgo(5) },
    {
      segment: 'SMALL_CAP',
      summary: 'Checked 42 projects on DefiLlama and DEX Screener. Quietmail is new.',
      rejected: [
        {
          code: 'USAGE_COLLAPSED',
          reason: 'Fees fell by 94 % in three months.',
          url: 'https://nullmask.example',
          tokens: [{ name: 'Nullmask', chain: 'solana', contractAddress: PAWS }],
        },
        {
          code: 'NOT_TRADABLE',
          reason: 'Only 8,000 USD liquidity on all chains.',
          url: 'https://grovekeeper.example',
          tokens: [{ name: 'Grovekeeper', chain: 'base', contractAddress: address('d') }],
        },
      ],
      sourcesFailed: ['Dune'],
      openCandidates: [
        {
          name: 'Lanternfish',
          chain: 'base',
          contractAddress: address('e'),
          reason: 'The product looks real, but there was no time to check it.',
        },
      ],
    },
  )
  return ids
}
