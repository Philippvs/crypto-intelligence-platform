import type * as React from 'react'
import { LinearProgress, Link, Stack, Typography } from '@mui/material'

import { scoreParts, type MoonshotCoin } from '../../data/moonshotSchemas'
import { Panel, PlainList, ScoreRow } from './moonshot.styles'
import { formatDateTime, scorePartLabels } from './moonshotLabels'

const POINTS_PER_PART = 20

/** Everything Grok wrote about the coin. */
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
    <Panel aria-labelledby="score-title" sx={{ order: 3 }}>
      <Typography id="score-title" variant="h2">
        Score: {coin.score.total} of 100
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Shows how interesting Grok finds the coin, not a chance of profit.
      </Typography>
      <PlainList sx={{ pl: 0, mt: 1 }}>
        {scoreParts.map((part) => {
          const { points, reason } = coin.score.parts[part]
          return (
            <ScoreRow key={part}>
              <span>{scorePartLabels[part]}</span>
              <LinearProgress
                variant="determinate"
                value={((points ?? 0) / POINTS_PER_PART) * 100}
                aria-hidden
              />
              <span className="points">
                {points === null ? 'No data' : `${points}/${POINTS_PER_PART}`}
              </span>
              <Typography className="reason" variant="body2" color="text.secondary">
                {reason}
              </Typography>
            </ScoreRow>
          )
        })}
      </PlainList>
    </Panel>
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
