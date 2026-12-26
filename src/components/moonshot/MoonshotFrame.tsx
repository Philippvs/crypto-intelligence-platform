import type * as React from 'react'
import { Alert, Button, Stack, Typography } from '@mui/material'

import { Desk, DeskTitle } from '../setups/setups.styles'

export type MoonshotFrameProps = {
  signedIn: boolean
  loading: boolean
  error: string | null
  onLoginClick: () => void
  children: React.ReactNode
}

/** Signed-out, loading and error states of both Moonshot pages. */
export const MoonshotFrame: React.FunctionComponent<MoonshotFrameProps> = ({
  signedIn,
  loading,
  error,
  onLoginClick,
  children,
}) => {
  if (!signedIn) {
    return (
      <Stack spacing={2}>
        <DeskTitle variant="h1">Moonshot Lab</DeskTitle>
        <Typography color="text.secondary">Sign in to see the coins that Grok found.</Typography>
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
