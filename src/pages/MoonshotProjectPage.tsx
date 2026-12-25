import type * as React from 'react'
import { Alert } from '@mui/material'

import { MoonshotFrame, type MoonshotSection } from '../components/moonshot/MoonshotFrame'
import { ProjectDetails } from '../components/moonshot/ProjectDetails'
import { useCanDecideMoonshot } from '../hooks/useCanDecideMoonshot'
import { useMoonshotDecision } from '../hooks/useMoonshotDecision'
import { useMoonshotProject } from '../hooks/useMoonshotProject'

export type MoonshotProjectPageProps = {
  signedIn: boolean
  userId: string | null
  onSectionChange: (section: MoonshotSection) => void
  onLoginClick: () => void
  projectId: string
  onBack: () => void
  onProjectOpen: (projectId: string) => void
  onResearchOpen: (runId: string) => void
}

export const MoonshotProjectPage: React.FunctionComponent<MoonshotProjectPageProps> = ({
  signedIn,
  userId,
  onSectionChange,
  onLoginClick,
  projectId,
  onBack,
  onProjectOpen,
  onResearchOpen,
}) => {
  const details = useMoonshotProject(projectId, signedIn)
  const canDecide = useCanDecideMoonshot(userId)
  const decision = useMoonshotDecision()

  return (
    <MoonshotFrame
      section="discovery"
      signedIn={signedIn}
      loading={details.isLoading || canDecide.isLoading}
      error={details.error?.message ?? null}
      unreadable={details.data?.unreadable ?? 0}
      onSectionChange={onSectionChange}
      onLoginClick={onLoginClick}
    >
      {details.data ? (
        <ProjectDetails
          details={details.data}
          canDecide={canDecide.data === true}
          onDecide={(input) => decision.mutateAsync(input)}
          onBack={onBack}
          onProjectOpen={onProjectOpen}
          onResearchOpen={onResearchOpen}
        />
      ) : (
        <Alert severity="warning">This project does not exist.</Alert>
      )}
    </MoonshotFrame>
  )
}
