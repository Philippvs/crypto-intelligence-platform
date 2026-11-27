import type * as React from 'react'
import { Box, Typography } from '@mui/material'

import type { MarketOverview } from '../../data/marketSchemas'
import { formatSpot } from './formatSpot'
import { AssetSwitcher, AssetTab, Meta, Mono, Surface } from './workspace.styles'

export type CoinHeaderProps = {
  asset: string | undefined
  assets: string[]
  overview: MarketOverview | undefined
  onAssetChange: (asset: string) => void
}

export const CoinHeader: React.FunctionComponent<CoinHeaderProps> = ({
  asset,
  assets,
  overview,
  onAssetChange,
}) => {
  const ticker = overview?.ticker24h
  const change = ticker?.priceChangePercent
  const changeColor =
    change === undefined ? 'text.secondary' : change >= 0 ? 'success.main' : 'error.main'

  return (
    <Surface>
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: { xs: '1fr', md: 'auto 1fr auto' },
          alignItems: 'center',
        }}
      >
        <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
          <Box
            aria-hidden
            sx={{
              width: 40,
              height: 40,
              border: 1,
              borderColor: 'divider',
              display: 'grid',
              placeItems: 'center',
              fontFamily: 'IBM Plex Mono, monospace',
              fontSize: '0.85rem',
            }}
          >
            {(asset ?? '?').slice(0, 3)}
          </Box>
          <Box>
            <Typography sx={{ fontFamily: 'Fraunces, Georgia, serif', fontWeight: 550 }}>
              {asset ?? 'No asset'}
              {overview ? (
                <Typography
                  component="span"
                  color="text.secondary"
                  sx={{ ml: 1, fontSize: '0.95rem' }}
                >
                  {overview.spot.symbol}
                </Typography>
              ) : null}
            </Typography>
            {assets.length > 0 ? (
              <AssetSwitcher role="tablist" aria-label="Assets" sx={{ mt: 0.75 }}>
                {assets.map((symbol) => (
                  <AssetTab
                    key={symbol}
                    type="button"
                    role="tab"
                    aria-selected={symbol === asset}
                    active={symbol === asset}
                    onClick={() => {
                      onAssetChange(symbol)
                    }}
                  >
                    {symbol}
                  </AssetTab>
                ))}
              </AssetSwitcher>
            ) : null}
          </Box>
        </Box>

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'center' }}>
          <Meta>
            Price{' '}
            <Mono>
              {overview ? formatSpot(overview.spot.price, overview.spot.quote) : 'Unavailable'}
            </Mono>
          </Meta>
          <Meta>
            24h{' '}
            <Box component="span" sx={{ color: changeColor }}>
              <Mono>
                {change === undefined
                  ? 'Unavailable'
                  : `${change > 0 ? '+' : ''}${change.toFixed(2)}%`}
              </Mono>
            </Box>
          </Meta>
          <Meta>
            High/Low{' '}
            <Mono>
              {ticker
                ? `${formatSpot(ticker.highPrice, '')} / ${formatSpot(ticker.lowPrice, '')}`
                : 'Unavailable'}
            </Mono>
          </Meta>
          <Meta>
            Volume{' '}
            <Mono>
              {ticker
                ? ticker.quoteVolume >= 1e6
                  ? `${(ticker.quoteVolume / 1e6).toFixed(2)}M`
                  : ticker.quoteVolume.toFixed(0)
                : 'Unavailable'}
            </Mono>
          </Meta>
        </Box>

        <Meta sx={{ textAlign: { md: 'right' } }}>
          Updated {overview?.spot.fetchedAt.slice(0, 19).replace('T', ' ') ?? '—'} UTC
        </Meta>
      </Box>
    </Surface>
  )
}
