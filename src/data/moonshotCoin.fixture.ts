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
    facts: {
      fees30dUsd: null,
      revenue30dUsd: null,
      activeUsers30d: { value: 4100, source: 'https://stats.acme.example' },
    },
    score: {
      total: 57,
      dataPercent: 78,
      exclusions: [],
      isCapped: false,
      capReasons: [],
      parts: {
        usage: {
          points: 11.1,
          maxPoints: 30,
          criteria: [
            { id: 'fees', value: 120_000, points: 6.5, maxPoints: 12, isHalf: false },
            { id: 'holderIncome', value: null, points: 0, maxPoints: 8, isHalf: false },
            { id: 'users', value: 4100, points: 1.1, maxPoints: 5, isHalf: true },
            { id: 'feesTrend', value: 12.4, points: 3.5, maxPoints: 5, isHalf: false },
          ],
        },
        upside: {
          points: 14.8,
          maxPoints: 25,
          criteria: [{ id: 'feeMultiple', value: 15.2, points: 9.4, maxPoints: 15, isHalf: false }],
        },
        tokens: { points: 13, maxPoints: 20, criteria: [] },
        development: { points: 11, maxPoints: 15, criteria: [] },
        trading: { points: 7.1, maxPoints: 10, criteria: [] },
      },
    },
    segment: 'SMALL_CAP',
    stage: 'VALIDATED',
    openPoints: [],
    figures: {
      market: {
        asOf: at,
        url: 'https://dexscreener.com/base/0x1',
        priceUsd: 0.51,
        marketCapUsd: 21_900_000,
        fdvUsd: 79_100_000,
        liquidityUsd: 3_640_000,
        volume24hUsd: 324_000,
        isLowerBound: false,
      },
      security: null,
      usage: null,
      development: null,
      problems: [],
    },
    mark: 'NONE',
    note: null,
    foundAt: at,
    reviewedAt: at,
    ...overrides,
  }
}
