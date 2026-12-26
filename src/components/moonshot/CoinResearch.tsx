import type * as React from 'react'
import { Link, Stack, Typography } from '@mui/material'

import type { MoonshotCoin } from '../../data/moonshotSchemas'
import { CoinScorePanel } from './CoinScorePanel'
import { Panel, PlainList } from './moonshot.styles'
import { formatDateTime, openPointLabels } from './moonshotLabels'

/** What Grok wrote about the coin, and the score that the server calculated. */
export const CoinResearch: React.FunctionComponent<{ coin: MoonshotCoin }> = ({ coin }) => (
  <>
    <Panel aria-labelledby="thesis-title">
      <Stack spacing={1.5}>
        <Typography id="thesis-title" variant="h2">
          Why it could grow
        </Typography>
        <Typography sx={{ whiteSpace: 'pre-wrap' }}>{coin.thesis}</Typography>
        <Typography>
          <strong>Biggest risk:</strong> {coin.mainRisk}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Checked by Grok on {formatDateTime(coin.reviewedAt)}
        </Typography>
      </Stack>
    </Panel>
    {coin.stage === 'WATCHLIST' ? (
      <Panel aria-labelledby="open-title" sx={{ order: 2 }}>
        <Typography id="open-title" variant="h2" sx={{ mb: 1 }}>
          Still open
        </Typography>
        <Typography sx={{ mb: 1 }}>
          This coin is on the watchlist, because something is missing, contradicts itself or speaks
          against it. Grok checks it again every week.
        </Typography>
        <PlainList>
          {coin.openPoints.map((point) => (
            <li key={point}>{openPointLabels[point]}</li>
          ))}
        </PlainList>
      </Panel>
    ) : null}
    <CoinScorePanel coin={coin} />
    <Panel aria-labelledby="sources-title" sx={{ order: 4 }}>
      <Typography id="sources-title" variant="h2" sx={{ mb: 1 }}>
        Sources
      </Typography>
      <PlainList>
        {coin.sources.map(({ title, url }) => (
          <li key={url}>
            <Link href={url} target="_blank" rel="noopener noreferrer">
              {title}
            </Link>
          </li>
        ))}
      </PlainList>
    </Panel>
  </>
)
