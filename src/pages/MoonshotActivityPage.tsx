import type * as React from 'react'

import { MoonshotFrame, type MoonshotSection } from '../components/moonshot/MoonshotFrame'
import { ActivityLog } from '../components/moonshot/ActivityLog'
import { useMoonshotActivity } from '../hooks/useMoonshotActivity'

export type MoonshotActivityPageProps = {
  signedIn: boolean
  onSectionChange: (section: MoonshotSection) => void
  onLoginClick: () => void
  onProjectOpen: (projectId: string) => void
}

export const MoonshotActivityPage: React.FunctionComponent<MoonshotActivityPageProps> = ({
  signedIn,
  onSectionChange,
  onLoginClick,
  onProjectOpen,
}) => {
  const activity = useMoonshotActivity(signedIn)

  return (
    <MoonshotFrame
      section="activity"
      signedIn={signedIn}
      loading={activity.isLoading}
      error={activity.error?.message ?? null}
      unreadable={activity.data?.unreadable ?? 0}
      onSectionChange={onSectionChange}
      onLoginClick={onLoginClick}
    >
      <ActivityLog entries={activity.data?.rows ?? []} onProjectOpen={onProjectOpen} />
    </MoonshotFrame>
  )
}
