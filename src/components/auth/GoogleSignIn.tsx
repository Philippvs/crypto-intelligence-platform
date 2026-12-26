import type * as React from 'react'
import { Alert, Button } from '@mui/material'

import { describeGoogleSignInError } from '../../data/googleSignInError'
import { useGoogleSignIn } from '../../hooks/useGoogleSignIn'

export type GoogleSignInProps = {
  onSuccess: () => void
}

export const GoogleSignIn: React.FunctionComponent<GoogleSignInProps> = ({ onSuccess }) => {
  const signIn = useGoogleSignIn()
  const errorMessage = signIn.isError ? describeGoogleSignInError(signIn.error) : null

  return (
    <>
      {errorMessage !== null ? <Alert severity="error">{errorMessage}</Alert> : null}
      <Button
        type="button"
        variant="contained"
        disabled={signIn.isPending}
        onClick={() => {
          signIn.mutate(undefined, { onSuccess: () => onSuccess() })
        }}
      >
        Mit Google anmelden
      </Button>
    </>
  )
}
