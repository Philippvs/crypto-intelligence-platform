import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { coinFixture } from '../../data/moonshotCoin.fixture'
import type { MoonshotCoin } from '../../data/moonshotSchemas'
import { CoinFiguresPanel } from './CoinFiguresPanel'
import { CoinNotePanel } from './CoinNotePanel'
import { CoinResearch } from './CoinResearch'
import { CoinTable } from './CoinTable'
import { LastSearch } from './LastSearch'
import { formatUsd } from './moonshotLabels'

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
    for (const text of ['Acme Proofs', 'ACME on Base', '57', '$21.9M', '$3.6M', 'One customer']) {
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

  it('offers no buttons without the role admin', () => {
    expect(table(coinFixture())).toContain('Hide Acme Proofs')
    expect(table(coinFixture(), false)).not.toContain('Hide Acme Proofs')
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

it('explains an empty lab', () => {
  expect(renderToStaticMarkup(<LastSearch search={null} />)).toContain('Grok has not searched yet')
})

it('keeps tiny prices readable', () => {
  expect(formatUsd(0.0000042)).toBe('$0.0000042')
  expect(formatUsd(0)).toBe('$0.00')
  expect(formatUsd(null)).toBe('No data')
})
