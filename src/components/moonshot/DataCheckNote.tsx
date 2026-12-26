import type * as React from 'react'
import { Box, Link, Typography } from '@mui/material'

import type { DataCheck } from '../../data/moonshotSchemas'
import { PlainList } from './moonshot.styles'
import { formatDateTime } from './moonshotLabels'

export type DataCheckNoteProps = {
  check: DataCheck
  onCoinOpen: (coinId: string) => void
}

/** Contradictions that the server found in its own figures after the last refresh. */
export const DataCheckNote: React.FunctionComponent<DataCheckNoteProps> = ({
  check: { checkedAt, coins, warnings },
  onCoinOpen,
}) => {
  if (warnings.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        Data check on {formatDateTime(checkedAt)}: {coins === 1 ? '1 coin' : `${coins} coins`},
        nothing unusual.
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
      <summary>
        Data check: {warnings.length === 1 ? '1 point' : `${warnings.length} points`} to look at
      </summary>
      <PlainList sx={{ mt: 1 }}>
        {warnings.map(({ coinId, coinName, detail, firstSeenAt }) => (
          <li key={`${coinId}|${detail}`}>
            {coinId === null ? null : (
              <>
                <Link component="button" type="button" onClick={() => onCoinOpen(coinId)}>
                  {coinName ?? coinId}
                </Link>
                {': '}
              </>
            )}
            {detail} Since {formatDateTime(firstSeenAt)}.
          </li>
        ))}
      </PlainList>
    </Box>
  )
}
