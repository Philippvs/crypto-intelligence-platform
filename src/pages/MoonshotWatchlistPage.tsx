import type * as React from 'react'

import { MoonshotFrame, type MoonshotSection } from '../components/moonshot/MoonshotFrame'
import { WatchlistDesk } from '../components/moonshot/WatchlistDesk'
import { useCanDecideMoonshot } from '../hooks/useCanDecideMoonshot'
import { useMoonshotDecision } from '../hooks/useMoonshotDecision'
import { useMoonshotProjects } from '../hooks/useMoonshotProjects'

export type MoonshotWatchlistPageProps = {
  signedIn: boolean
  userId: string | null
  onSectionChange: (section: MoonshotSection) => void
  onLoginClick: () => void
  onProjectOpen: (projectId: string) => void
}

export const MoonshotWatchlistPage: React.FunctionComponent<MoonshotWatchlistPageProps> = ({
  signedIn,
  userId,
  onSectionChange,
  onLoginClick,
  onProjectOpen,
}) => {
  const projects = useMoonshotProjects(signedIn)
  const canDecide = useCanDecideMoonshot(userId)
  const decision = useMoonshotDecision()

  return (
    <MoonshotFrame
      section="watchlist"
      signedIn={signedIn}
      loading={projects.isLoading || canDecide.isLoading}
      error={projects.error?.message ?? null}
      unreadable={projects.data?.unreadable ?? 0}
      onSectionChange={onSectionChange}
      onLoginClick={onLoginClick}
    >
      <WatchlistDesk
        projects={projects.data?.rows ?? []}
        canDecide={canDecide.data === true}
        onDecide={(input) => decision.mutateAsync(input)}
        onProjectOpen={onProjectOpen}
      />
    </MoonshotFrame>
  )
}
