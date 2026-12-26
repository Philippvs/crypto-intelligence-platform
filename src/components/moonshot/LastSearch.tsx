import type * as React from 'react'
import { Box, Link, Typography } from '@mui/material'

import type { MoonshotSearch } from '../../data/moonshotSchemas'
import { PlainList } from './moonshot.styles'
import { formatDateTime } from './moonshotLabels'

/** What Grok did last, so that a quiet list does not look like a broken bot. */
export const LastSearch: React.FunctionComponent<{ search: MoonshotSearch | null }> = ({
  search,
}) => {
  if (search === null) {
    return (
      <Typography color="text.secondary">
        Grok has not searched yet. New coins appear here after its first search.
      </Typography>
    )
  }
  const { finishedAt, summary, rejected, sourcesFailed } = search
  return (
    <Box sx={{ maxWidth: '46rem', overflowWrap: 'anywhere' }}>
      <Typography color="text.secondary">
        Last search by Grok: {formatDateTime(finishedAt)}. {summary}
      </Typography>
      {sourcesFailed.length > 0 ? (
        <Typography variant="body2" color="text.secondary">
          Did not answer: {sourcesFailed.join(', ')}
        </Typography>
      ) : null}
      {rejected.length > 0 ? (
        <Box component="details" sx={{ mt: 1, '& summary': { cursor: 'pointer' } }}>
          <summary>Checked and rejected ({rejected.length})</summary>
          <PlainList sx={{ mt: 1 }}>
            {rejected.map(({ name, reason, url }) => (
              <li key={`${name}|${reason}`}>
                {url === undefined ? (
                  name
                ) : (
                  <Link href={url} target="_blank" rel="noopener noreferrer">
                    {name}
                  </Link>
                )}
                : {reason}
              </li>
            ))}
          </PlainList>
        </Box>
      ) : null}
    </Box>
  )
}
