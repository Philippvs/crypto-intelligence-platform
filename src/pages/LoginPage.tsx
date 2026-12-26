import type * as React from 'react'
import { Button, Paper, Stack, Typography } from '@mui/material'

import { DemoSignInForm } from '../components/auth/DemoSignInForm'
import { GoogleSignIn } from '../components/auth/GoogleSignIn'

export type LoginPageProps = {
  /** Emulators only: show the seeded email/password login instead of Google. */
  showDemoLogin: boolean
  onSuccess: () => void
  onHomeClick: () => void
}

export const LoginPage: React.FunctionComponent<LoginPageProps> = ({
  showDemoLogin,
  onSuccess,
  onHomeClick,
}) => {
  return (
    <Paper
      elevation={0}
      sx={{
        p: { xs: 2.5, sm: 3 },
        maxWidth: 420,
        mx: 'auto',
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
      }}
    >
      <Stack spacing={2}>
        <Typography variant="h1" sx={{ fontSize: '1.5rem' }}>
          Sign in
        </Typography>
        {showDemoLogin ? (
          <DemoSignInForm onSuccess={onSuccess} />
        ) : (
          <GoogleSignIn onSuccess={onSuccess} />
        )}
        <Button type="button" onClick={onHomeClick}>
          Back home
        </Button>
      </Stack>
    </Paper>
  )
}
