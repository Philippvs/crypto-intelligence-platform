import type { MoonshotCoin } from './moonshotSchemas'

/** Test data for one complete coin. */
export function coinFixture(overrides: Partial<MoonshotCoin> = {}): MoonshotCoin {
  const at = '2026-12-20T08:00:00.000Z'
  return {
    id: 'coin_base_1',
    chain: 'base',
    contractAddress: '0x1111111111111111111111111111111111111111',
    name: 'Acme Proofs',
    symbol: 'ACME',
    description: 'Verifies AI inference.',
    thesis: 'Paid usage grows.',
    mainRisk: 'One customer pays most fees',
    links: { website: 'https://acme.example' },
    sources: [{ title: 'Docs', url: 'https://docs.acme.example' }],
    score: {
      total: 57,
      parts: {
        product: { points: 16, reason: 'Live.' },
        adoption: { points: 12, reason: 'Fees.' },
        team: { points: 14, reason: 'Known.' },
        tokenomics: { points: null, reason: 'No schedule found.' },
        upside: { points: 15, reason: 'Small.' },
      },
    },
    figures: {
      market: {
        asOf: at,
        url: 'https://dexscreener.com/base/0x1',
        priceUsd: 0.51,
        marketCapUsd: 21_950_000,
        fdvUsd: 79_100_000,
        liquidityUsd: 3_640_000,
        volume24hUsd: 324_000,
        isLowerBound: false,
      },
      security: null,
      usage: null,
      problems: [],
    },
    mark: 'NONE',
    note: null,
    foundAt: at,
    reviewedAt: at,
    ...overrides,
  }
}
