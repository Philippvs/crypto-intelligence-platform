import type * as React from 'react'
import { Stack, Typography } from '@mui/material'

import { ChatGptConnection } from '../components/moonshot/ChatGptConnection'
import { ChatGptGuide } from '../components/moonshot/ChatGptGuide'
import { chatGptServerUrl } from '../data/chatgptApi'
import { useCanDecideMoonshot } from '../hooks/useCanDecideMoonshot'
import { useChatGptConnection, useDisconnectChatGpt } from '../hooks/useChatGptConnection'

export const ChatGptGuidePage: React.FunctionComponent<{ userId: string }> = ({ userId }) => {
  const canDecide = useCanDecideMoonshot(userId)
  const connection = useChatGptConnection(true)
  const disconnect = useDisconnectChatGpt()

  return (
    <Stack spacing={3} sx={{ maxWidth: 640, mx: 'auto' }}>
      <Typography variant="h1" sx={{ fontSize: '1.5rem' }}>
        Connect ChatGPT
      </Typography>
      <ChatGptConnection
        connectedAt={connection.data}
        error={disconnect.error?.message ?? connection.error?.message ?? null}
        busy={disconnect.isPending}
        onDisconnect={() => disconnect.mutate()}
      />
      <ChatGptGuide serverUrl={chatGptServerUrl} canConnect={canDecide.data} />
    </Stack>
  )
}
