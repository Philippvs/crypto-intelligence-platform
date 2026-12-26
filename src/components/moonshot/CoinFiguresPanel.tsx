import type * as React from 'react'
import { Alert, Button, Link, Stack, Typography } from '@mui/material'

import type { CoinSecurity, MoonshotCoin } from '../../data/moonshotSchemas'
import { FactGrid, Panel, PlainList } from './moonshot.styles'
import { chainLabel, formatCount, formatDateTime, formatPercent, formatUsd } from './moonshotLabels'

const Facts: React.FunctionComponent<{ facts: ReadonlyArray<readonly [string, string]> }> = ({
  facts,
}) => (
  <FactGrid>
    {facts.map(([label, value]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </FactGrid>
)

const Source: React.FunctionComponent<{ name: string; url: string; asOf: string }> = ({
  name,
  url,
  asOf,
}) => (
  <Typography variant="body2" color="text.secondary">
    <Link href={url} target="_blank" rel="noopener noreferrer">
      {name}
    </Link>
    , {formatDateTime(asOf)}
  </Typography>
)

const Security: React.FunctionComponent<{ security: CoinSecurity }> = ({ security }) => {
  const { critical, warnings, unknownChecks } = security
  return (
    <Stack spacing={1.5}>
      {critical.length > 0 ? (
        <Alert severity="error">
          <PlainList>
            {critical.map(({ check, meaning }) => (
              <li key={check}>{meaning}</li>
            ))}
          </PlainList>
        </Alert>
      ) : (
        <Typography>No critical finding. That alone does not make a coin safe.</Typography>
      )}
      {warnings.length > 0 ? (
        <PlainList>
          {warnings.map(({ check, meaning }) => (
            <li key={check}>{meaning}</li>
          ))}
        </PlainList>
      ) : null}
      {unknownChecks.length > 0 ? (
        <Typography variant="body2" color="text.secondary">
          {unknownChecks.length === 1
            ? 'One check has no result.'
            : `${unknownChecks.length} checks have no result.`}
        </Typography>
      ) : null}
      <Facts
        facts={[
          ['Holders', formatCount(security.holderCount)],
          ['Largest holders own', formatPercent(security.topHoldersPercent)],
          ['Creator owns', formatPercent(security.creatorPercent)],
          ['Tax on buying', formatPercent(security.buyTaxPercent)],
          ['Tax on selling', formatPercent(security.sellTaxPercent)],
        ]}
      />
      <Source name="Powered by GoPlus Security" url="https://gopluslabs.io" asOf={security.asOf} />
    </Stack>
  )
}

export type CoinFiguresPanelProps = {
  coin: MoonshotCoin
  canEdit: boolean
  refreshing: boolean
  onRefresh: () => void
}

/** Figures that the server loaded itself. */
export const CoinFiguresPanel: React.FunctionComponent<CoinFiguresPanelProps> = ({
  coin,
  canEdit,
  refreshing,
  onRefresh,
}) => {
  const { market, security, usage, problems } = coin.figures
  const atLeast = market.isLowerBound ? 'at least ' : ''
  return (
    <>
      <Panel aria-labelledby="market-title" sx={{ order: 2 }}>
        <Stack spacing={1.5}>
          <Stack
            direction="row"
            sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}
          >
            <Typography id="market-title" variant="h2">
              Market
            </Typography>
            {canEdit ? (
              <Button type="button" size="small" disabled={refreshing} onClick={onRefresh}>
                {refreshing ? 'Loading figures…' : 'Refresh figures'}
              </Button>
            ) : null}
          </Stack>
          {problems.length > 0 ? (
            <Alert severity="warning">
              {problems.map((problem) => (
                <div key={problem}>{problem}</div>
              ))}
            </Alert>
          ) : null}
          <Facts
            facts={[
              ['Price', formatUsd(market.priceUsd)],
              ['Market cap', formatUsd(market.marketCapUsd)],
              ['Value of all tokens', formatUsd(market.fdvUsd)],
              ['Liquidity', `${atLeast}${formatUsd(market.liquidityUsd)}`],
              ['Volume in 24 hours', `${atLeast}${formatUsd(market.volume24hUsd)}`],
            ]}
          />
          {(market.otherChains ?? []).length > 0 ? (
            <Typography variant="body2" color="text.secondary">
              Liquidity and volume include{' '}
              {(market.otherChains ?? []).map(({ chain }) => chainLabel(chain)).join(', ')}.
            </Typography>
          ) : null}
          <Source name="DEX Screener" url={market.url} asOf={market.asOf} />
        </Stack>
      </Panel>
      {usage !== null ? (
        <Panel aria-labelledby="usage-title" sx={{ order: 2 }}>
          <Stack spacing={1.5}>
            <Typography id="usage-title" variant="h2">
              Usage
            </Typography>
            <Facts
              facts={[
                ['Fees in 30 days', formatUsd(usage.fees30dUsd)],
                ['Revenue in 30 days', formatUsd(usage.revenue30dUsd)],
                [
                  'Income of token holders in 30 days',
                  formatUsd(usage.holdersRevenue30dUsd ?? null),
                ],
                ['Money deposited', formatUsd(usage.tvlUsd)],
                ['Deposits, 7 days', formatPercent(usage.tvlChange7dPercent)],
              ]}
            />
            <Source name="DefiLlama" url={usage.url} asOf={usage.asOf} />
          </Stack>
        </Panel>
      ) : null}
      <Panel aria-labelledby="security-title" sx={{ order: 2 }}>
        <Typography id="security-title" variant="h2" sx={{ mb: 1.5 }}>
          Security
        </Typography>
        {security === null ? (
          <Typography color="text.secondary">This coin could not be checked.</Typography>
        ) : (
          <Security security={security} />
        )}
      </Panel>
    </>
  )
}
