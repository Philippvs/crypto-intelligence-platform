import type * as React from 'react'
import { Alert, Button, Stack, Typography } from '@mui/material'

import { useAnswerChatGptConnection } from '../hooks/useAnswerChatGptConnection'
import { useCanDecideMoonshot } from '../hooks/useCanDecideMoonshot'
import { ChatGptGuidePage } from './ChatGptGuidePage'
import { LoginPage } from './LoginPage'

export type ConnectChatGptPageProps = {
  /** Request of ChatGPT as the server encoded it; null shows the guide. */
  request: string | null
  session: { loading: boolean; userId: string | null; email: string | null }
  showDemoLogin: boolean
  onHomeClick: () => void
  /** Leaves the app and returns to ChatGPT. */
  onAnswered: (redirectTo: string) => void
}

export const ConnectChatGptPage: React.FunctionComponent<ConnectChatGptPageProps> = ({
  request,
  session,
  showDemoLogin,
  onHomeClick,
  onAnswered,
}) => {
  const answer = useAnswerChatGptConnection()
  const canDecide = useCanDecideMoonshot(session.userId)

  if (session.loading) return <Typography role="status">Loading…</Typography>
  if (session.userId === null) {
    return (
      <Stack spacing={2}>
        <Typography sx={{ maxWidth: 420, mx: 'auto' }}>
          {request === null
            ? 'Sign in to see how to connect ChatGPT.'
            : 'ChatGPT wants to connect to this app. Sign in to continue.'}
        </Typography>
        <LoginPage
          showDemoLogin={showDemoLogin}
          onSuccess={() => undefined}
          onHomeClick={onHomeClick}
        />
      </Stack>
    )
  }

  if (request === null) return <ChatGptGuidePage userId={session.userId} />

  const busy = answer.isPending || answer.isSuccess
  const respond = (allow: boolean): void => {
    answer.mutate({ request, allow }, { onSuccess: onAnswered })
  }

  return (
    <Stack spacing={2} sx={{ maxWidth: 520, mx: 'auto' }}>
      <Typography variant="h1" sx={{ fontSize: '1.5rem' }}>
        Connect ChatGPT?
      </Typography>
      <Typography>Signed in as {session.email ?? 'unknown account'}.</Typography>
      <div>
        <Typography>ChatGPT will be able to:</Typography>
        <ul>
          <li>read all projects, research and investment proposals in Moonshot Lab</li>
          <li>approve or reject projects for research in your name</li>
          <li>send research questions to Grok and change your watchlist</li>
        </ul>
        <Typography>
          It cannot approve investment proposals, and it cannot buy or sell anything.
        </Typography>
      </div>
      <Typography color="text.secondary">
        Allow this only if you just started the connection in ChatGPT yourself. You can disconnect
        at any time in Moonshot Lab under “AI agents”.
      </Typography>
      {canDecide.data === false ? (
        <Alert severity="warning">Your account needs the role “admin” to connect ChatGPT.</Alert>
      ) : null}
      {answer.error !== null ? <Alert severity="error">{answer.error.message}</Alert> : null}
      <Stack direction="row" spacing={1}>
        <Button
          type="button"
          variant="contained"
          disabled={busy || canDecide.data !== true}
          onClick={() => respond(true)}
        >
          Allow
        </Button>
        <Button type="button" disabled={busy} onClick={() => respond(false)}>
          Cancel
        </Button>
      </Stack>
    </Stack>
  )
}
