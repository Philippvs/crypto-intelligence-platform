import type * as React from 'react'
import { Typography } from '@mui/material'

import { MoonshotFrame, type MoonshotSection } from '../components/moonshot/MoonshotFrame'
import { ProposalList } from '../components/moonshot/ProposalList'
import { useCanDecideMoonshot } from '../hooks/useCanDecideMoonshot'
import { useMoonshotDecision } from '../hooks/useMoonshotDecision'
import { useInvestmentProposals } from '../hooks/useInvestmentProposals'

export type MoonshotProposalsPageProps = {
  signedIn: boolean
  userId: string | null
  onSectionChange: (section: MoonshotSection) => void
  onLoginClick: () => void
  onProjectOpen: (projectId: string) => void
  onResearchOpen: (runId: string) => void
}

export const MoonshotProposalsPage: React.FunctionComponent<MoonshotProposalsPageProps> = ({
  signedIn,
  userId,
  onSectionChange,
  onLoginClick,
  onProjectOpen,
  onResearchOpen,
}) => {
  const proposals = useInvestmentProposals(signedIn)
  const canDecide = useCanDecideMoonshot(userId)
  const decision = useMoonshotDecision()

  return (
    <MoonshotFrame
      section="proposals"
      signedIn={signedIn}
      loading={proposals.isLoading || canDecide.isLoading}
      error={proposals.error?.message ?? null}
      unreadable={proposals.data?.unreadable ?? 0}
      onSectionChange={onSectionChange}
      onLoginClick={onLoginClick}
    >
      {proposals.data?.rows.length === 0 ? (
        <Typography>
          No proposals yet. Grok creates one only when approved research supports an investment.
        </Typography>
      ) : null}
      <ProposalList
        proposals={proposals.data?.rows ?? []}
        canDecide={canDecide.data === true}
        onDecide={(input) => decision.mutateAsync(input)}
        onProjectOpen={onProjectOpen}
        onResearchOpen={onResearchOpen}
      />
    </MoonshotFrame>
  )
}
