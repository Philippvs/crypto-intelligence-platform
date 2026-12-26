import type * as React from 'react'
import { Box, Chip, Typography } from '@mui/material'

import type { CoinMark, MoonshotCoin } from '../../data/moonshotSchemas'
import { isNewCoin, valuationOf } from '../../data/moonshotViews'
import { CoinMarkButtons } from './CoinMarkButtons'
import { CoinColumns, CoinRow, CoinRows, NameButton, RowFigure } from './moonshot.styles'
import { chainLabel, formatUsd } from './moonshotLabels'

export type CoinTableProps = {
  coins: readonly MoonshotCoin[]
  /** Time of loading, for the tag "New". */
  now: number
  canEdit: boolean
  /** Coin that is being changed. */
  busyCoinId: string | null
  onCoinOpen: (coinId: string) => void
  onMark: (coinId: string, mark: CoinMark) => void
}

export const CoinTable: React.FunctionComponent<CoinTableProps> = ({
  coins,
  now,
  canEdit,
  busyCoinId,
  onCoinOpen,
  onMark,
}) => (
  <Box>
    <CoinColumns aria-hidden>
      <div>Coin</div>
      <div>Score</div>
      <div>Market cap</div>
      <div>Liquidity</div>
      <div>Biggest risk</div>
      <div />
    </CoinColumns>
    <CoinRows aria-label="Coins">
      {coins.map((coin) => {
        const valuation = valuationOf(coin)
        const criticalCount = coin.figures.security?.critical.length ?? 0
        return (
          <CoinRow key={coin.id} aria-label={coin.name}>
            <Box sx={{ gridArea: 'name', minWidth: 0 }}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
                <NameButton type="button" onClick={() => onCoinOpen(coin.id)}>
                  {coin.name}
                </NameButton>
                {coin.stage === 'WATCHLIST' ? <Chip label="Watchlist" size="small" /> : null}
                {isNewCoin(coin, now) ? <Chip label="New" size="small" color="primary" /> : null}
                {(coin.note?.text ?? '') !== '' ? <Chip label="Note" size="small" /> : null}
              </Box>
              <Typography variant="body2" color="text.secondary">
                {coin.symbol} on {chainLabel(coin.chain)}
              </Typography>
            </Box>
            <RowFigure sx={{ gridArea: 'score' }}>
              <small className="label">Score</small>
              <strong>{coin.score.total ?? 'None'}</strong>
              <small>
                {coin.score.total === null ? 'excluded' : `${coin.score.dataPercent}% data`}
              </small>
            </RowFigure>
            <RowFigure sx={{ gridArea: 'cap' }}>
              <small className="label">Market cap</small>
              {formatUsd(valuation.usd)}
              {valuation.isDiluted ? <small>all tokens</small> : null}
            </RowFigure>
            <RowFigure sx={{ gridArea: 'liquidity' }}>
              <small className="label">Liquidity</small>
              {formatUsd(coin.figures.market.liquidityUsd)}
            </RowFigure>
            <Box sx={{ gridArea: 'risk', minWidth: 0 }}>
              <Typography variant="body2">{coin.mainRisk}</Typography>
              {criticalCount > 0 ? (
                <Typography variant="body2" color="error">
                  Critical security finding
                </Typography>
              ) : null}
            </Box>
            <Box sx={{ gridArea: 'actions', textAlign: 'right' }}>
              {canEdit ? (
                <CoinMarkButtons
                  coin={coin}
                  busy={busyCoinId === coin.id}
                  onMark={(mark) => onMark(coin.id, mark)}
                />
              ) : null}
            </Box>
          </CoinRow>
        )
      })}
    </CoinRows>
  </Box>
)
