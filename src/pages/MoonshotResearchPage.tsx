import type * as React from 'react'

import { MoonshotFrame, type MoonshotSection } from '../components/moonshot/MoonshotFrame'
import { ResearchRunList } from '../components/moonshot/ResearchRunList'
import { useMoonshotRuns } from '../hooks/useMoonshotRuns'

export type MoonshotResearchPageProps = {
  signedIn: boolean
  onSectionChange: (section: MoonshotSection) => void
  onLoginClick: () => void
  onResearchOpen: (runId: string) => void
}

export const MoonshotResearchPage: React.FunctionComponent<MoonshotResearchPageProps> = ({
  signedIn,
  onSectionChange,
  onLoginClick,
  onResearchOpen,
}) => {
  const runs = useMoonshotRuns(signedIn)

  return (
    <MoonshotFrame
      section="research"
      signedIn={signedIn}
      loading={runs.isLoading}
      error={runs.error?.message ?? null}
      unreadable={runs.data?.unreadable ?? 0}
      onSectionChange={onSectionChange}
      onLoginClick={onLoginClick}
    >
      <ResearchRunList
        runs={runs.data?.research ?? []}
        emptyText="No research yet. Approve a project under Discovery to start one."
        onResearchOpen={onResearchOpen}
      />
    </MoonshotFrame>
  )
}
