import type * as React from 'react'
import { Alert } from '@mui/material'

import { MoonshotFrame, type MoonshotSection } from '../components/moonshot/MoonshotFrame'
import { ResearchRunView } from '../components/moonshot/ResearchRunView'
import { useCanDecideMoonshot } from '../hooks/useCanDecideMoonshot'
import { useMoonshotDecision } from '../hooks/useMoonshotDecision'
import { useResearchRun } from '../hooks/useResearchRun'

export type MoonshotResearchRunPageProps = {
  signedIn: boolean
  userId: string | null
  onSectionChange: (section: MoonshotSection) => void
  onLoginClick: () => void
  runId: string
  onBack: () => void
  onProjectOpen: (projectId: string) => void
  onResearchOpen: (runId: string) => void
}

export const MoonshotResearchRunPage: React.FunctionComponent<MoonshotResearchRunPageProps> = ({
  signedIn,
  userId,
  onSectionChange,
  onLoginClick,
  runId,
  onBack,
  onProjectOpen,
  onResearchOpen,
}) => {
  const details = useResearchRun(runId, signedIn)
  const canDecide = useCanDecideMoonshot(userId)
  const decision = useMoonshotDecision()

  return (
    <MoonshotFrame
      section="research"
      signedIn={signedIn}
      loading={details.isLoading || canDecide.isLoading}
      error={details.error?.message ?? null}
      unreadable={0}
      onSectionChange={onSectionChange}
      onLoginClick={onLoginClick}
    >
      {details.data ? (
        <ResearchRunView
          details={details.data}
          canDecide={canDecide.data === true}
          onDecide={(input) => decision.mutateAsync(input)}
          onBack={onBack}
          onProjectOpen={onProjectOpen}
          onResearchOpen={onResearchOpen}
        />
      ) : (
        <Alert severity="warning">This research does not exist.</Alert>
      )}
    </MoonshotFrame>
  )
}
