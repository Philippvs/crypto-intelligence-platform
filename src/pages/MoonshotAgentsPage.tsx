import type * as React from 'react'

import { MoonshotFrame, type MoonshotSection } from '../components/moonshot/MoonshotFrame'
import { AgentsDesk } from '../components/moonshot/AgentsDesk'
import { agentOverviews } from '../data/moonshotAgents'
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
      {runs.data !== undefined ? <AgentsDesk agents={agentOverviews(runs.data)} /> : null}
    </MoonshotFrame>
  )
}
