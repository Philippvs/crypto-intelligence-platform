import type * as React from 'react'
import { useState } from 'react'
import { Alert, Box, Button, Link, Stack, Typography } from '@mui/material'

const EXAMPLES = [
  'Which new coins look most interesting, and what speaks against them?',
  'Research the first one: who holds the tokens, and when do more unlock? Save the result as a note.',
  'Hide the last one.',
]

export type ChatGptGuideProps = {
  serverUrl: string
  /** False when the account may not connect ChatGPT; undefined while unknown. */
  canConnect: boolean | undefined
}

export const ChatGptGuide: React.FunctionComponent<ChatGptGuideProps> = ({
  serverUrl,
  canConnect,
}) => {
  const [copyResult, setCopyResult] = useState<string | null>(null)

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(serverUrl)
      setCopyResult('Address copied.')
    } catch {
      setCopyResult('Copying failed. Select the address and copy it yourself.')
    }
  }

  return (
    <Stack spacing={2}>
      {canConnect === false ? (
        <Alert severity="warning">Your account needs the role “admin” to connect ChatGPT.</Alert>
      ) : null}

      <Typography variant="h2" sx={{ fontSize: '1.2rem' }}>
        How to connect
      </Typography>
      <Box component="ol" sx={{ m: 0, pl: 3, '& > li': { mb: 1.5 } }}>
        <li>
          On a computer, open{' '}
          <Link href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer">
            chatgpt.com/plugins
          </Link>
          , choose the plus button and then <strong>Add custom MCP server</strong>.
        </li>
        <li>
          Enter the name <strong>Moonshot Lab</strong> and this server URL:
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mt: 0.5 }}>
            <Box component="code" sx={{ overflowWrap: 'anywhere' }}>
              {serverUrl}
            </Box>
            <Button type="button" size="small" variant="outlined" onClick={() => void copy()}>
              Copy address
            </Button>
          </Box>
          <Typography role="status" variant="body2" color="text.secondary">
            {copyResult}
          </Typography>
        </li>
        <li>
          Choose <strong>OAuth</strong> as authentication. If ChatGPT asks how to register the
          client, choose <strong>CIMD</strong>.
        </li>
        <li>
          Choose <strong>Create as a plugin</strong> and install it. This app opens: sign in and
          choose <strong>Allow</strong>.
        </li>
        <li>
          Start a new chat, type <strong>@</strong> and select Moonshot Lab.
        </li>
      </Box>
      <Typography variant="body2" color="text.secondary">
        No “Add custom MCP server”? OpenAI documents it for Business, Enterprise and Edu. Other
        plans may not have it, or may only allow reading.
      </Typography>

      <Typography variant="h2" sx={{ fontSize: '1.2rem' }}>
        What you can ask
      </Typography>
      <Box component="ul" sx={{ m: 0, pl: 3 }}>
        {EXAMPLES.map((example) => (
          <li key={example}>“{example}”</li>
        ))}
      </Box>
      <Typography variant="body2" color="text.secondary">
        Nothing can be bought or sold. Older versions of a note stay stored.
      </Typography>
    </Stack>
  )
}
