/** Invented demo coins for the local emulator. Written through the real domain, without network. */
import { finishSearch, markCoin, saveCoin, saveNote } from './lib/domain/moonshot/coins.js'
import { CLEAN_SECURITY, createFakeSources } from './moonshot.testkit.js'

const address = (digit) => `0x${digit.repeat(40)}`
const hoursAgo = (hours) => new Date(Date.now() - hours * 3_600_000)

const parts = (...points) =>
  Object.fromEntries(
    ['product', 'adoption', 'team', 'tokenomics', 'upside'].map((part, index) => [
      part,
      points[index],
    ]),
  )
const rate = (points, reason) => ({ points, reason })

const COINS = [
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
        fees: { last30dUsd: 3_700_000 },
        revenue: { last30dUsd: 296_000 },
      },
    },
    description: 'Lending pools that pay a part of their fees to token holders.',
    thesis:
      'Users pay 3.7 million USD fees in 30 days while the coin is valued at 13 million. A part of the revenue goes to holders, which few projects of this size do.',
    mainRisk: 'Fees fell by 59 % in one month',
    score: parts(
      rate(16, 'Live since 2025 with two audits.'),
      rate(17, 'High fees, but falling.'),
      rate(15, 'The founder built a known exchange before.'),
      rate(9, '37 % for team and investors, still locked.'),
      rate(12, 'Low valuation compared to its fees.'),
    ),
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
    },
    description: 'Encrypted messages between wallets, paid per message.',
    thesis: 'Paid messages doubled in two months and the team ships every week.',
    mainRisk: 'Everything depends on a single developer',
    score: parts(
      rate(15, 'The app works on Base mainnet.'),
      rate(11, '4,100 paying wallets in the last 30 days.'),
      rate(8, 'One known developer.'),
      rate(null, 'No official supply schedule found.'),
      rate(16, 'Very small valuation in a large market.'),
    ),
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
    score: parts(
      rate(12, 'Two pilot cities.'),
      rate(6, 'Little volume so far.'),
      rate(12, 'Team from the energy sector.'),
      rate(4, 'Ten wallets hold 88 %.'),
      rate(10, 'Already expensive for its usage.'),
    ),
  },
  {
    hours: 120,
    chain: 'solana',
    contractAddress: 'So11111111111111111111111111111111111111112',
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
    score: parts(
      rate(0, 'No product.'),
      rate(4, 'Only trading.'),
      rate(null, 'The team is unknown.'),
      rate(8, 'Fixed supply.'),
      rate(8, 'Small, but without a reason to grow.'),
    ),
    mark: 'HIDDEN',
  },
]

/** Returns the ids by symbol. */
export async function seedMoonshotDemo(store) {
  const tokens = Object.fromEntries(
    COINS.map(({ contractAddress, token }) => [contractAddress, token]),
  )
  const ids = {}
  for (const { hours, token, note, mark, ...research } of COINS) {
    const now = () => hoursAgo(hours)
    const ctx = { store, now, sources: createFakeSources(tokens) }
    const site = `https://${token.name.toLowerCase().replace(' ', '-')}.example`
    const { coin } = await saveCoin(ctx, {
      ...research,
      links: { website: site, x: `https://x.com/${token.symbol.toLowerCase()}_demo` },
      sources: [{ title: `${token.name} documentation`, url: `${site}/docs` }],
    })
    ids[token.symbol] = coin.id
    if (note !== undefined) {
      const first = { coinId: coin.id, text: note.split('\n')[0], baseVersion: 0 }
      await saveNote(ctx, 'chatgpt', first)
      await saveNote(ctx, 'app', { coinId: coin.id, text: note, baseVersion: 1 })
    }
    if (mark !== undefined) await markCoin(ctx, { coinId: coin.id, mark })
  }
  await finishSearch(
    { store, now: () => hoursAgo(5) },
    {
      summary: 'Checked 42 projects on DefiLlama and DEX Screener. Quietmail is new.',
      rejected: [
        {
          name: 'Nullmask',
          reason: 'Team wallets hold more than 40 %.',
          url: 'https://nullmask.example',
        },
        { name: 'Grovekeeper', reason: 'Only 8,000 USD liquidity.' },
      ],
      sourcesFailed: ['Dune'],
    },
  )
  return ids
}
