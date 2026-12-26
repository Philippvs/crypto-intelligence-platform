import { renderToStaticMarkup } from 'react-dom/server'
import * as v from 'valibot'
import { describe, expect, it } from 'vitest'

import { coinFixture } from '../../data/moonshotCoin.fixture'
import {
  moonshotCoinSchema,
  moonshotSearchSchema,
  type DataCheck,
  type MoonshotCoin,
  type SegmentOutcomes,
} from '../../data/moonshotSchemas'
import { CoinCheckPanel } from './CoinCheckPanel'
import { CoinFiguresPanel } from './CoinFiguresPanel'
import { CoinNotePanel } from './CoinNotePanel'
import { CoinResearch } from './CoinResearch'
import { CoinTable } from './CoinTable'
import { DataCheckNote } from './DataCheckNote'
import { LastSearch } from './LastSearch'
import { formatUsd } from './moonshotLabels'
import { OutcomeNote } from './OutcomeNote'

const nothing = (): void => {}
const { figures } = coinFixture()

function table(coin: MoonshotCoin, canEdit = true): string {
  return renderToStaticMarkup(
    <CoinTable
      coins={[coin]}
      now={Date.parse('2026-12-26T00:00:00Z')}
      canEdit={canEdit}
      busyCoinId={null}
      onCoinOpen={nothing}
      onMark={nothing}
    />,
  )
}

function figuresOf(coin: MoonshotCoin): string {
  return renderToStaticMarkup(
    <CoinFiguresPanel coin={coin} canEdit refreshing={false} onRefresh={nothing} />,
  )
}

describe('CoinTable', () => {
  it('shows score, value and risk', () => {
    const html = table(coinFixture())
    for (const text of [
      'Acme Proofs',
      'ACME on Base',
      '57',
      '78% data',
      '$21.9M',
      '$3.6M',
      'One customer',
    ]) {
      expect(html).toContain(text)
    }
    expect(html).not.toContain('Critical security finding')
  })

  it('marks a diluted value and a critical finding', () => {
    const html = table(
      coinFixture({
        figures: {
          ...figures,
          market: { ...figures.market, marketCapUsd: null },
          security: {
            asOf: figures.market.asOf,
            critical: [{ check: 'is_honeypot', meaning: 'It cannot be sold.' }],
            warnings: [],
            unknownChecks: [],
            buyTaxPercent: null,
            sellTaxPercent: null,
            holderCount: null,
            topHoldersPercent: null,
            creatorPercent: null,
          },
        },
      }),
    )
    expect(html).toContain('all tokens')
    expect(html).toContain('Critical security finding')
  })

  it('shows an excluded coin without a score', () => {
    const { score } = coinFixture()
    const html = table(
      coinFixture({ score: { ...score, total: null, exclusions: ['LOW_LIQUIDITY'] } }),
    )
    expect(html).toContain('excluded')
    expect(html).not.toContain('<strong>57</strong>')
  })

  it('offers no buttons without the role admin', () => {
    expect(table(coinFixture())).toContain('Hide Acme Proofs')
    expect(table(coinFixture(), false)).not.toContain('Hide Acme Proofs')
  })
})

describe('DataCheckNote', () => {
  const checkedAt = figures.market.asOf
  const note = (warnings: DataCheck['warnings']) =>
    renderToStaticMarkup(
      <DataCheckNote check={{ checkedAt, coins: 24, warnings }} onCoinOpen={nothing} />,
    )

  it('says when everything fits together', () => {
    expect(note([])).toContain('24 coins, nothing unusual')
  })

  it('names coins and sources with a problem', () => {
    const html = note([
      { coinId: 'coin_1', coinName: 'Unitas', detail: 'Fees are missing.', firstSeenAt: checkedAt },
      { coinId: null, coinName: null, detail: 'GoPlus is silent.', firstSeenAt: checkedAt },
    ])
    for (const text of ['Data check: 2 points to look at', 'Unitas', 'Fees are missing.']) {
      expect(html).toContain(text)
    }
    expect(html).toContain('GoPlus is silent.')
  })
})

describe('OutcomeNote', () => {
  const none = {
    count: 0,
    medianPercent: null,
    againstBitcoinPercent: null,
    doubled: 0,
    halved: 0,
  }
  const note = (firstStartedAt: string | null, first: Partial<SegmentOutcomes['groups'][0]> = {}) =>
    renderToStaticMarkup(
      <OutcomeNote
        outcomes={{
          segment: 'SMALL_CAP',
          firstStartedAt,
          groups: [
            { group: 'VALIDATED', tracked: 2, results: [{ days: 30, ...none }], ...first },
            { group: 'NOT_LISTED', tracked: 5, results: [{ days: 30, ...none }] },
          ],
        }}
      />,
    )

  it('says when the first results come', () => {
    expect(note(null)).toBe('')
    const html = note('2026-12-27T11:00:00Z')
    expect(html).toContain('7 decisions followed')
    expect(html).toContain('2027')
  })

  it('compares the groups and warns about too few coins', () => {
    const results = [
      { days: 30, count: 2, medianPercent: 12.5, againstBitcoinPercent: -3, doubled: 1, halved: 0 },
    ]
    const html = note('2026-12-27T11:00:00Z', { results })
    for (const text of ['typically +12.5%', 'against Bitcoin -3%', '1 of 2', 'Too few coins']) {
      expect(html).toContain(text)
    }
    expect(html).toContain('no results yet')
  })
})

describe('coin page', () => {
  it('shows gaps as gaps, not as zero', () => {
    expect(renderToStaticMarkup(<CoinResearch coin={coinFixture()} />)).toContain('No data')
    const html = figuresOf(
      coinFixture({ figures: { ...figures, problems: ['GoPlus does not know this token.'] } }),
    )
    expect(html).toContain('This coin could not be checked.')
    expect(html).toContain('GoPlus does not know this token.')
    expect(html).not.toContain('Fees in 30 days')
  })

  it('shows what is good and what is weak with its limits', () => {
    const html = renderToStaticMarkup(<CoinCheckPanel coin={coinFixture()} />)
    for (const text of [
      'Quick check',
      'At least $50,000 liquidity',
      '$3.6M',
      '+12.4%',
      'Good from +15%, weak below -15%',
      'Good from $200K, weak below $50K',
      'Good up to 15 times, weak above 35 times',
      '0 good, 4 fair, 0 weak, 1 without data',
    ]) {
      expect(html).toContain(text)
    }
    // Groups without a value are left out.
    expect(html).not.toContain('Speaks against it')
  })

  it('explains every point of the score', () => {
    const html = renderToStaticMarkup(<CoinResearch coin={coinFixture()} />)
    for (const text of [
      'Score: 57 of 100',
      '78% of the points',
      '$120K',
      '15.2 times',
      '4,100',
      'Counts half: found by Grok',
      'href="https://stats.acme.example"',
    ]) {
      expect(html).toContain(text)
    }
    const { score } = coinFixture()
    expect(html).not.toContain('Limited to')
    const capped = coinFixture({ score: { ...score, total: 50, isCapped: true } })
    expect(renderToStaticMarkup(<CoinResearch coin={capped} />)).toContain('Limited to 50 points')
    const excluded = coinFixture({
      score: { ...score, total: null, exclusions: ['HIGH_SELL_TAX'] },
    })
    const excludedHtml = renderToStaticMarkup(<CoinResearch coin={excluded} />)
    expect(excludedHtml).toContain('No score')
    expect(excludedHtml).toContain('More than 10% tax on selling.')
  })

  it('says who wrote the note and links its sources', () => {
    const savedAt = figures.market.asOf
    const html = renderToStaticMarkup(
      <CoinNotePanel
        note={{
          version: 2,
          text: 'Real fees: https://a.example <b>x</b>',
          author: 'chatgpt',
          savedAt,
        }}
        olderNotes={[{ version: 1, text: 'Old text', author: 'app', savedAt }]}
        canEdit={false}
        onSave={async () => {}}
      />,
    )
    expect(html).toContain('ChatGPT, ')
    expect(html).toContain('href="https://a.example"')
    expect(html).toContain('&lt;b&gt;')
    expect(html).toContain('Older versions (1)')
    expect(html).not.toContain('Edit note')
  })
})

it('says what is still open for a coin on the watchlist', () => {
  const coin = coinFixture({ stage: 'WATCHLIST', openPoints: ['NO_USAGE_FIGURE', 'LITTLE_DATA'] })
  expect(table(coin)).toContain('Watchlist')
  expect(table(coinFixture())).not.toContain('Watchlist')
  const html = renderToStaticMarkup(<CoinResearch coin={coin} />)
  expect(html).toContain('No usage figure was found.')
  expect(html).toContain('Less than 60% of the points could be checked.')
  expect(renderToStaticMarkup(<CoinResearch coin={coinFixture()} />)).not.toContain('Still open')
})

it('names what speaks against a coin on the watchlist', () => {
  const stored = JSON.parse(JSON.stringify(coinFixture())) as Record<string, unknown>
  const coin = v.parse(moonshotCoinSchema, {
    ...stored,
    stage: 'WATCHLIST',
    openPoints: [
      'MARKET_CAP_CONFLICT',
      'LITTLE_USAGE',
      'USAGE_COLLAPSED',
      'CONCENTRATED',
      'HOLDER_CONFLICT',
    ],
  })
  const html = renderToStaticMarkup(<CoinResearch coin={coin} />)
  expect(html).toContain('Two sources show very different market caps.')
  expect(html).toContain('Hardly anybody uses it yet')
  expect(html).toContain('by more than half')
  expect(html).toContain('own more than 80%')
  expect(html).toContain('The figures about the holders contradict each other.')
})

it('lists what Grok left for the next search', () => {
  const search = {
    finishedAt: figures.market.asOf,
    summary: 'Done.',
    sourcesFailed: [],
    rejected: [],
  }
  const render = (more: object) =>
    renderToStaticMarkup(
      <LastSearch search={v.parse(moonshotSearchSchema, { ...search, ...more })} />,
    )
  const html = render({
    openCandidates: [
      { name: 'Later Coin', chain: 'bsc', contractAddress: '0xdef', reason: 'No time.' },
    ],
  })
  for (const text of ['Left for the next search (1)', 'Later Coin', 'BNB Chain', '0xdef']) {
    expect(html).toContain(text)
  }
  expect(render({})).not.toContain('Left for the next search')
})

it('shows rejections with their proof, and old ones without an address', () => {
  const html = renderToStaticMarkup(
    <LastSearch
      search={v.parse(moonshotSearchSchema, {
        finishedAt: figures.market.asOf,
        summary: 'Done.',
        sourcesFailed: [],
        rejected: [
          {
            code: 'USAGE_COLLAPSED',
            reason: 'Fees fell by 95 %.',
            url: 'https://proof.example',
            recheckAt: null,
            tokens: [{ name: 'Fallen', chain: 'bsc', contractAddress: '0xabc' }],
          },
          { name: 'Old entry', reason: 'No data.' },
        ],
      })}
    />,
  )
  for (const text of [
    'Checked and rejected (2)',
    'Usage collapsed',
    'https://proof.example',
    'Fallen',
    'BNB Chain',
    '0xabc',
    'Old entry',
  ]) {
    expect(html).toContain(text)
  }
})

it('explains an empty lab', () => {
  expect(renderToStaticMarkup(<LastSearch search={null} />)).toContain('Grok has not searched yet')
})

it('keeps tiny prices readable', () => {
  expect(formatUsd(0.0000042)).toBe('$0.0000042')
  expect(formatUsd(0)).toBe('$0.00')
  expect(formatUsd(null)).toBe('No data')
  expect(formatUsd(22_000_000)).toBe('$22M')
  expect(formatUsd(21_950_000)).toMatch(/^\$(21\.9|22)M$/)
})
