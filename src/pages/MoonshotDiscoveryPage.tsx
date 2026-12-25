import type * as React from 'react'

import { MoonshotFrame, type MoonshotSection } from '../components/moonshot/MoonshotFrame'
import { DiscoveryDesk } from '../components/moonshot/DiscoveryDesk'
import type { DiscoveryFilter } from '../data/moonshotViews'
import { useCanDecideMoonshot } from '../hooks/useCanDecideMoonshot'
import { useMoonshotDecision } from '../hooks/useMoonshotDecision'
import { useMoonshotProjects } from '../hooks/useMoonshotProjects'
import { useMoonshotRuns } from '../hooks/useMoonshotRuns'

export type MoonshotDiscoveryPageProps = {
  signedIn: boolean
  userId: string | null
  onSectionChange: (section: MoonshotSection) => void
  onLoginClick: () => void
  filter: DiscoveryFilter
  compared: string[]
  onFilterChange: (filter: DiscoveryFilter) => void
  onComparedChange: (projectIds: string[]) => void
  onProjectOpen: (projectId: string) => void
}

export const MoonshotDiscoveryPage: React.FunctionComponent<MoonshotDiscoveryPageProps> = ({
  signedIn,
  userId,
  onSectionChange,
  onLoginClick,
  filter,
  compared,
  onFilterChange,
  onComparedChange,
  onProjectOpen,
}) => {
  const projects = useMoonshotProjects(signedIn)
  const runs = useMoonshotRuns(signedIn)
  const canDecide = useCanDecideMoonshot(userId)
  const decision = useMoonshotDecision()

  return (
    <MoonshotFrame
      section="discovery"
      signedIn={signedIn}
      loading={projects.isLoading || runs.isLoading || canDecide.isLoading}
      error={(projects.error ?? runs.error)?.message ?? null}
      unreadable={projects.data?.unreadable ?? 0}
      onSectionChange={onSectionChange}
      onLoginClick={onLoginClick}
    >
      <DiscoveryDesk
        projects={projects.data?.rows ?? []}
        latestRun={runs.data?.discovery[0] ?? null}
        filter={filter}
        compared={compared}
        canDecide={canDecide.data === true}
        onDecide={(input) => decision.mutateAsync(input)}
        onFilterChange={onFilterChange}
        onComparedChange={onComparedChange}
        onProjectOpen={onProjectOpen}
      />
    </MoonshotFrame>
  )
}
