import type * as React from 'react'
import { useState } from 'react'
import { Alert, Button, Stack, TextField, Typography } from '@mui/material'

import { useDemoSignIn } from '../../hooks/useDemoSignIn'

export type DemoSignInFormProps = {
  onSuccess: () => void
}

export const DemoSignInForm: React.FunctionComponent<DemoSignInFormProps> = ({ onSuccess }) => {
  const signIn = useDemoSignIn()
  const [email, setEmail] = useState('demo@example.com')
  const [password, setPassword] = useState('password123')

  const onSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    signIn.mutate({ email, password }, { onSuccess: () => onSuccess() })
  }

  return (
    <Stack component="form" spacing={2} onSubmit={onSubmit}>
      <Typography color="text.secondary" variant="body2">
        Local demo: demo@example.com / password123 (after `pnpm seed` / `pnpm dev:local`)
      </Typography>
      <TextField
        label="Email"
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        required
        fullWidth
      />
      <TextField
        label="Password"
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        required
        fullWidth
      />
      {signIn.isError ? (
        <Alert severity="error">
          {signIn.error instanceof Error ? signIn.error.message : 'Sign-in failed'}
        </Alert>
      ) : null}
      <Button type="submit" variant="contained" disabled={signIn.isPending}>
        {signIn.isPending ? 'Signing in…' : 'Sign in'}
      </Button>
    </Stack>
  )
}
