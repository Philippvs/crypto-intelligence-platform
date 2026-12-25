import type * as React from 'react'
import { Stack, Typography } from '@mui/material'

import type { PaperHoldings } from '../../data/paperHoldings'
import { formatMoney, formatSignedMoney } from '../formatMoney'
import { formatPrice } from '../formatPrice'
import { EmptyNote, SectionTitle, Surface } from './workspace.styles'

export type PortfolioSectionProps = {
  asset: string | undefined
  /** Undefined while loading or when it could not be loaded. */
  holdings: PaperHoldings | undefined
  holdingsError: boolean
}

function priceList(prices: number[]): string {
  return prices.map(formatPrice).join(', ')
}

export const PortfolioSection: React.FunctionComponent<PortfolioSectionProps> = ({
  asset,
  holdings,
  holdingsError,
}) => {
  const position = holdings?.position ?? null
  const orderLines =
    holdings === undefined
      ? []
      : [
          { label: 'Open buys', prices: holdings.buys },
          { label: 'Open sells', prices: holdings.sells },
          { label: 'Stop', prices: holdings.stops },
        ].filter((line) => line.prices.length > 0)

  return (
    <Surface>
      <SectionTitle>Your Paper trades</SectionTitle>
      {holdings === undefined ? (
        <EmptyNote>
          {holdingsError
            ? 'Your Paper trades could not be loaded. Reload the page to try again.'
            : 'Your Paper position and open orders appear here once you are signed in.'}
        </EmptyNote>
      ) : (
        <Stack spacing={1.5}>
          {position !== null ? (
            <div>
              <Typography>
                {Number(position.quantity).toLocaleString('en-US', { maximumSignificantDigits: 6 })}{' '}
                {asset}, worth {formatMoney(position.marketValue)}
              </Typography>
              <EmptyNote>
                Average entry {formatPrice(Number(position.averageEntryPrice))}, unrealized{' '}
                {formatSignedMoney(position.unrealizedPnl)}
              </EmptyNote>
            </div>
          ) : (
            <EmptyNote>No open {asset} position.</EmptyNote>
          )}
          {orderLines.map((line) => (
            <Typography key={line.label}>
              {line.label}: {priceList(line.prices)}
            </Typography>
          ))}
          {orderLines.length === 0 ? <EmptyNote>No open {asset} orders.</EmptyNote> : null}
          <EmptyNote>Paper trades are simulated. Tenor does not trade on real exchanges.</EmptyNote>
        </Stack>
      )}
    </Surface>
  )
}
