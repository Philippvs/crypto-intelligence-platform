import type * as React from 'react'

import { Stack } from '@mui/material'

import { ChatGptConnection } from '../components/moonshot/ChatGptConnection'
import { MoonshotFrame, type MoonshotSection } from '../components/moonshot/MoonshotFrame'
import { AgentsDesk } from '../components/moonshot/AgentsDesk'
import { agentOverviews } from '../data/moonshotAgents'
import { useChatGptConnection, useDisconnectChatGpt } from '../hooks/useChatGptConnection'
import { useMoonshotRuns } from '../hooks/useMoonshotRuns'

export type MoonshotAgentsPageProps = {
  signedIn: boolean
  onSectionChange: (section: MoonshotSection) => void
  onLoginClick: () => void
}

export const MoonshotAgentsPage: React.FunctionComponent<MoonshotAgentsPageProps> = ({
  signedIn,
  onSectionChange,
  onLoginClick,
}) => {
  const runs = useMoonshotRuns(signedIn)
  const connection = useChatGptConnection(signedIn)
  const disconnect = useDisconnectChatGpt()

  return (
    <MoonshotFrame
      section="agents"
      signedIn={signedIn}
      loading={runs.isLoading}
      error={runs.error?.message ?? null}
      unreadable={runs.data?.unreadable ?? 0}
      onSectionChange={onSectionChange}
      onLoginClick={onLoginClick}
    >
      {runs.data !== undefined ? (
        <Stack spacing={3}>
          <AgentsDesk agents={agentOverviews(runs.data)} />
          <ChatGptConnection
            connectedAt={connection.data}
            error={disconnect.error?.message ?? connection.error?.message ?? null}
            busy={disconnect.isPending}
            onDisconnect={() => disconnect.mutate()}
          />
        </Stack>
      ) : null}
    </MoonshotFrame>
  )
}
