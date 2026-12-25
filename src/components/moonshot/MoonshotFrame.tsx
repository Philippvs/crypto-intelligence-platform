import type * as React from 'react'
import { Alert, Box, Button, Stack, Tab, Tabs, Typography } from '@mui/material'

import { Desk, DeskTitle } from '../setups/setups.styles'

export type MoonshotSection =
  'discovery' | 'research' | 'watchlist' | 'proposals' | 'agents' | 'activity'

const SECTIONS: ReadonlyArray<{ id: MoonshotSection; label: string }> = [
  { id: 'discovery', label: 'Discovery' },
  { id: 'research', label: 'Research' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'proposals', label: 'Proposals' },
  { id: 'agents', label: 'AI agents' },
  { id: 'activity', label: 'Activity' },
]

export type MoonshotFrameProps = {
  section: MoonshotSection
  signedIn: boolean
  loading: boolean
  error: string | null
  /** Stored entries that do not match the expected format. */
  unreadable: number
  onSectionChange: (section: MoonshotSection) => void
  onLoginClick: () => void
  children: React.ReactNode
}

/** Shared head of all Moonshot pages with the signed-out, loading and error states. */
export const MoonshotFrame: React.FunctionComponent<MoonshotFrameProps> = ({
  section,
  signedIn,
  loading,
  error,
  unreadable,
  onSectionChange,
  onLoginClick,
  children,
}) => {
  if (!signedIn) {
    return (
      <Stack spacing={2}>
        <DeskTitle variant="h1">Moonshot Lab</DeskTitle>
        <Typography color="text.secondary">
          Sign in to see the projects that Grok discovered.
        </Typography>
        <Button
          type="button"
          variant="contained"
          onClick={onLoginClick}
          sx={{ alignSelf: 'start' }}
        >
          Sign in
        </Button>
      </Stack>
    )
  }
  return (
    <Desk>
      <Box>
        <DeskTitle variant="h1">Moonshot Lab</DeskTitle>
        <Tabs
          value={section}
          onChange={(_event, next: MoonshotSection) => onSectionChange(next)}
          variant="scrollable"
          allowScrollButtonsMobile
          aria-label="Moonshot Lab sections"
          sx={{ borderBottom: 1, borderColor: 'divider', mt: 1 }}
        >
          {SECTIONS.map(({ id, label }) => (
            <Tab key={id} value={id} label={label} />
          ))}
        </Tabs>
      </Box>
      {unreadable > 0 ? (
        <Alert severity="warning">
          {unreadable} stored {unreadable === 1 ? 'entry has' : 'entries have'} an unknown format
          and {unreadable === 1 ? 'is' : 'are'} not shown.
        </Alert>
      ) : null}
      {error !== null ? (
        <Alert severity="error">{error}</Alert>
      ) : loading ? (
        <Typography role="status">Loading…</Typography>
      ) : (
        children
      )}
    </Desk>
  )
}
