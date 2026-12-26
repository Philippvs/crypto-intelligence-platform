import type * as React from 'react'
import { Box, Link, Typography } from '@mui/material'

import type { MoonshotSearch } from '../../data/moonshotSchemas'
import { PlainList } from './moonshot.styles'
import { chainLabel, formatDateTime, rejectCodeLabels } from './moonshotLabels'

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
  const { finishedAt, summary, rejected, sourcesFailed, openCandidates } = search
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
            {rejected.map((entry) =>
              'tokens' in entry ? (
                <li key={`${entry.code}|${entry.reason}`}>
                  <Link href={entry.url} target="_blank" rel="noopener noreferrer">
                    {rejectCodeLabels[entry.code]}
                  </Link>
                  : {entry.reason}
                  <PlainList>
                    {entry.tokens.map(({ name, chain, contractAddress }) => (
                      <li key={`${chain}|${contractAddress}`}>
                        {name} on {chainLabel(chain)}: <code>{contractAddress}</code>
                      </li>
                    ))}
                  </PlainList>
                </li>
              ) : (
                <li key={`${entry.name}|${entry.reason}`}>
                  {entry.url === undefined ? (
                    entry.name
                  ) : (
                    <Link href={entry.url} target="_blank" rel="noopener noreferrer">
                      {entry.name}
                    </Link>
                  )}
                  : {entry.reason}
                </li>
              ),
            )}
          </PlainList>
        </Box>
      ) : null}
      {openCandidates.length > 0 ? (
        <Box component="details" sx={{ mt: 1, '& summary': { cursor: 'pointer' } }}>
          <summary>Left for the next search ({openCandidates.length})</summary>
          <PlainList sx={{ mt: 1 }}>
            {openCandidates.map(({ name, chain, contractAddress, reason }) => (
              <li key={`${chain}|${contractAddress}`}>
                {name} on {chainLabel(chain)}: {reason} <code>{contractAddress}</code>
              </li>
            ))}
          </PlainList>
        </Box>
      ) : null}
    </Box>
  )
}
