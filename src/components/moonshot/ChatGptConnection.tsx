import type * as React from 'react'
import { Alert, Box, Button, Stack, Typography } from '@mui/material'

import { formatDateTime } from './moonshotLabels'

export type ChatGptConnectionProps = {
  /** Undefined while loading, null when not connected. */
  connectedAt: string | null | undefined
  error: string | null
  busy: boolean
  onDisconnect: () => void
}

export const ChatGptConnection: React.FunctionComponent<ChatGptConnectionProps> = ({
  connectedAt,
  error,
  busy,
  onDisconnect,
}) => (
  <Stack component="section" aria-label="ChatGPT" spacing={0.5}>
    <Typography variant="h3">ChatGPT</Typography>
    <Typography variant="body2" color="text.secondary" sx={{ maxWidth: '46rem' }}>
      Researches the coins with you and keeps your notes in Moonshot Lab up to date.
    </Typography>
    {error !== null ? <Alert severity="error">{error}</Alert> : null}
    {connectedAt === null ? (
      <Typography variant="body2">Not connected. Start the connection in ChatGPT.</Typography>
    ) : connectedAt !== undefined ? (
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
        <Typography variant="body2">Connected since {formatDateTime(connectedAt)}</Typography>
        <Button type="button" size="small" disabled={busy} onClick={onDisconnect}>
          Disconnect ChatGPT
        </Button>
      </Box>
    ) : error === null ? (
      <Typography variant="body2" role="status">
        Checking the connection…
      </Typography>
    ) : null}
  </Stack>
)
