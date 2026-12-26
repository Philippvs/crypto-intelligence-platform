import type * as React from 'react'
import { Box, Typography } from '@mui/material'

import type { OutcomeResult, SegmentOutcomes } from '../../data/moonshotSchemas'
import { PlainList } from './moonshot.styles'
import { formatDateTime } from './moonshotLabels'

const DAY_MS = 24 * 60 * 60 * 1000
const FIRST_RESULT_DAYS = 30
/** Below this a single coin changes the result too much. */
const ENOUGH_COINS = 20

const groupLabels: Readonly<Record<SegmentOutcomes['groups'][number]['group'], string>> = {
  VALIDATED: 'Validated',
  WATCHLIST: 'Watchlist',
  NOT_LISTED: 'Not in the list',
}

const percent = (value: number): string => `${value > 0 ? '+' : ''}${value}%`

function describe({
  count,
  medianPercent,
  againstBitcoinPercent,
  doubled,
  halved,
}: OutcomeResult): string {
  if (medianPercent === null || againstBitcoinPercent === null) return 'no results yet'
  const few = count < ENOUGH_COINS ? ' Too few coins to judge.' : ''
  return `typically ${percent(medianPercent)}, against Bitcoin ${percent(againstBitcoinPercent)}. ${doubled} of ${count} at least doubled, ${halved} lost half or more.${few}`
}

/** Shows whether the rules really find better coins than those that were left out. */
export const OutcomeNote: React.FunctionComponent<{ outcomes: SegmentOutcomes }> = ({
  outcomes: { firstStartedAt, groups },
}) => {
  if (firstStartedAt === null) return null
  const tracked = groups.reduce((sum, group) => sum + group.tracked, 0)
  const hasResults = groups.some(({ results }) => results.some(({ count }) => count > 0))
  const coins = tracked === 1 ? '1 decision' : `${tracked} decisions`
  if (!hasResults) {
    const first = new Date(Date.parse(firstStartedAt) + FIRST_RESULT_DAYS * DAY_MS).toISOString()
    return (
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        Success check: {coins} followed. First results from {formatDateTime(first)}.
      </Typography>
    )
  }
  return (
    <Box
      component="details"
      sx={{
        mt: 1,
        maxWidth: '46rem',
        overflowWrap: 'anywhere',
        '& summary': { cursor: 'pointer' },
      }}
    >
      <summary>Success check: how {coins} turned out</summary>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        The rules work only if validated coins do better than those not in the list.
      </Typography>
      <PlainList sx={{ mt: 1 }}>
        {groups.map(({ group, tracked: own, results }) => (
          <li key={group}>
            {groupLabels[group]} ({own})
            <PlainList>
              {results.map((result) => (
                <li key={result.days}>
                  After {result.days} days: {describe(result)}
                </li>
              ))}
            </PlainList>
          </li>
        ))}
      </PlainList>
    </Box>
  )
}
