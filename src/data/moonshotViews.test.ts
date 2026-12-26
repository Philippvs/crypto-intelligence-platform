import { describe, expect, it } from 'vitest'

import { coinFixture } from './moonshotCoin.fixture'
import { isNewCoin, selectCoins, selectSegment, splitLinks, valuationOf } from './moonshotViews'

const market = coinFixture().figures.market
const withCap = (name: string, marketCapUsd: number | null, fdvUsd: number | null) =>
  coinFixture({
    id: name,
    name,
    figures: { ...coinFixture().figures, market: { ...market, marketCapUsd, fdvUsd } },
  })
const names = (coins: ReturnType<typeof selectCoins>): string[] => coins.map(({ name }) => name)

describe('selectCoins', () => {
  it('shows hidden coins only in their own list', () => {
    const coins = [
      coinFixture({ name: 'Plain' }),
      coinFixture({ name: 'Star', mark: 'FAVORITE' }),
      coinFixture({ name: 'Gone', mark: 'HIDDEN' }),
    ]
    expect(names(selectCoins(coins, 'all', 'score'))).toEqual(['Plain', 'Star'])
    expect(names(selectCoins(coins, 'favorites', 'score'))).toEqual(['Star'])
    expect(names(selectCoins(coins, 'hidden', 'score'))).toEqual(['Gone'])
  })

  it('separates validated coins from the watchlist', () => {
    const { score } = coinFixture()
    const coins = [
      coinFixture({ name: 'Early', stage: 'WATCHLIST', score: { ...score, total: 90 } }),
      coinFixture({ name: 'Checked', score: { ...score, total: 40 } }),
      coinFixture({ name: 'Gone', stage: 'WATCHLIST', mark: 'HIDDEN' }),
    ]
    expect(names(selectCoins(coins, 'validated', 'score'))).toEqual(['Checked'])
    expect(names(selectCoins(coins, 'watchlist', 'score'))).toEqual(['Early'])
    // Points of a coin with gaps cannot be compared with those of a checked one.
    expect(names(selectCoins(coins, 'all', 'score'))).toEqual(['Checked', 'Early'])
  })

  it('sorts by market cap with unknown values last', () => {
    const coins = [
      withCap('Unknown B', null, null),
      withCap('Big', 9_000_000, null),
      withCap('Unknown A', null, null),
      withCap('Diluted', null, 4_000_000),
      withCap('Small', 1_000_000, 8_000_000),
    ]
    expect(names(selectCoins(coins, 'all', 'marketCap'))).toEqual([
      'Small',
      'Diluted',
      'Big',
      'Unknown A',
      'Unknown B',
    ])
  })

  it('sorts by score and by date', () => {
    const { score } = coinFixture()
    const coins = [
      coinFixture({ name: 'Old', score: { ...score, total: 80 }, foundAt: '2026-12-01T00:00:00Z' }),
      coinFixture({ name: 'New', score: { ...score, total: 40 }, foundAt: '2026-12-20T00:00:00Z' }),
    ]
    expect(names(selectCoins(coins, 'all', 'score'))).toEqual(['Old', 'New'])
    expect(names(selectCoins(coins, 'all', 'newest'))).toEqual(['New', 'Old'])
    const excluded = coinFixture({ name: 'Excluded', score: { ...score, total: null } })
    const worst = coinFixture({ name: 'Worst', score: { ...score, total: 0 } })
    expect(names(selectCoins([excluded, worst], 'all', 'score'))).toEqual(['Worst', 'Excluded'])
  })
})

it('keeps coins, reports and warnings of both groups apart', () => {
  const search = (segment: 'SMALL_CAP' | 'MID_CAP', summary: string) => ({
    segment,
    summary,
    finishedAt: '2026-12-26T09:00:00Z',
    rejected: [],
    sourcesFailed: [],
    openCandidates: [],
  })
  const warning = (coinId: string | null) => ({
    coinId,
    coinName: coinId,
    detail: 'x',
    firstSeenAt: '2026-12-26T09:00:00Z',
  })
  const overview = {
    coins: [
      coinFixture({ id: 'small' }),
      coinFixture({ id: 'mid', segment: 'MID_CAP' }),
      coinFixture({ id: 'gone', segment: 'MID_CAP', mark: 'HIDDEN' }),
    ],
    searches: [search('SMALL_CAP', 'newest'), search('MID_CAP', 'mid'), search('MID_CAP', 'old')],
    dataCheck: {
      checkedAt: '2026-12-26T09:00:00Z',
      coins: 2,
      warnings: [warning('small'), warning('mid'), warning(null)],
    },
  }
  const mid = selectSegment(overview, 'MID_CAP')
  expect(mid.coins.map(({ id }) => id)).toEqual(['mid', 'gone'])
  expect(mid.lastSearch?.summary).toBe('mid')
  expect(mid.dataCheck?.coins).toBe(1)
  expect(mid.dataCheck?.warnings.map(({ coinId }) => coinId)).toEqual(['mid', null])
  expect(selectSegment({ ...overview, searches: [] }, 'SMALL_CAP').lastSearch).toBeNull()
})

it('says when the valuation counts all tokens', () => {
  expect(valuationOf(withCap('A', null, 5))).toEqual({ usd: 5, isDiluted: true })
  expect(valuationOf(withCap('A', null, null))).toEqual({ usd: null, isDiluted: false })
})

it('calls a coin new for two days', () => {
  const coin = coinFixture({ foundAt: '2026-12-20T00:00:00Z' })
  expect(isNewCoin(coin, Date.parse('2026-12-21T23:59:00Z'))).toBe(true)
  expect(isNewCoin(coin, Date.parse('2026-12-22T00:01:00Z'))).toBe(false)
})

describe('splitLinks', () => {
  it('links web addresses without the punctuation after them', () => {
    expect(splitLinks('See https://a.example/x?y=1. Then (http://b.example)!')).toEqual([
      { text: 'See ' },
      { text: 'https://a.example/x?y=1', href: 'https://a.example/x?y=1' },
      { text: '. Then (' },
      { text: 'http://b.example', href: 'http://b.example' },
      { text: ')!' },
    ])
  })

  it('never links other schemes', () => {
    const text = 'javascript:alert(1) data:text/html,x'
    expect(splitLinks(text)).toEqual([{ text }])
  })
})
