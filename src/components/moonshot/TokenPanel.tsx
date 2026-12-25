import type * as React from 'react'
import { Typography } from '@mui/material'

import type { MoonshotToken } from '../../data/moonshotSchemas'
import { FactGrid, Panel } from './moonshot.styles'
import { formatAmount, formatDateTime, formatUsd, readable } from './moonshotLabels'

const addressNotes: Readonly<Record<MoonshotToken['addressCheck'], string>> = {
  FORMAT_VALID: 'Format checked. Compare it with the official source before you use it.',
  FORMAT_UNKNOWN: 'The format on this blockchain cannot be checked.',
  NATIVE: 'Native coin, no contract.',
  NO_CONTRACT: 'No contract yet.',
}

export const TokenPanel: React.FunctionComponent<{ token: MoonshotToken }> = ({ token }) => {
  const { market } = token
  const facts: ReadonlyArray<readonly [string, string]> = [
    ['Token status', readable(token.launchStatus)],
    ['Price', formatUsd(market?.priceUsd)],
    ['Market cap', formatUsd(market?.marketCap)],
    ['Fully diluted value', formatUsd(market?.fdv)],
    ['Liquidity', formatUsd(market?.liquidityUsd)],
    ['Volume, 24 hours', formatUsd(market?.volume24hUsd)],
    ['Circulating supply', formatAmount(market?.circulatingSupply)],
    ['Total supply', formatAmount(market?.totalSupply)],
    ['Maximum supply', formatAmount(market?.maxSupply)],
    ['Holders', formatAmount(market?.holderCount)],
  ]
  return (
    <Panel>
      <Typography variant="h3">
        {token.symbol ?? token.name ?? 'Token'} on {readable(token.chain)}
      </Typography>
      {token.contractAddress !== undefined ? (
        <Typography
          sx={{ fontFamily: '"IBM Plex Mono", monospace', overflowWrap: 'anywhere', my: 0.5 }}
        >
          {token.contractAddress}
        </Typography>
      ) : null}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {addressNotes[token.addressCheck]}{' '}
        {market === undefined
          ? 'No market figures yet.'
          : `Market figures from ${formatDateTime(market.asOf)}.`}
      </Typography>
      <FactGrid>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </FactGrid>
    </Panel>
  )
}
