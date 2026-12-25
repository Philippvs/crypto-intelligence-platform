import type * as React from 'react'
import { useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material'

import type { MoonshotDecisionInput } from '../../data/moonshotApi'
import type { InvestmentProposal } from '../../data/moonshotSchemas'
import { proposalStatusAt } from '../../data/moonshotViews'
import {
  FactGrid,
  NameButton,
  Panel,
  PlainList,
  Tag,
  TwoColumns,
  type Tone,
} from './moonshot.styles'
import {
  formatDateTime,
  formatUsd,
  horizonLabels,
  proposalStatusLabels,
  readable,
} from './moonshotLabels'
import { ScoreStrip } from './ScoreStrip'
import { TextDecisionDialog } from './TextDecisionDialog'

export type ProposalListProps = {
  proposals: InvestmentProposal[]
  canDecide: boolean
  onDecide: (input: MoonshotDecisionInput) => Promise<void>
  onProjectOpen: (projectId: string) => void
  onResearchOpen: (runId: string) => void
}

export const ProposalList: React.FunctionComponent<ProposalListProps> = ({
  proposals,
  ...actions
}) => (
  <Stack spacing={2}>
    {proposals.map((proposal) => (
      <ProposalCard key={proposal.id} proposal={proposal} {...actions} />
    ))}
  </Stack>
)

const statusTones: Readonly<Record<InvestmentProposal['status'], Tone>> = {
  PENDING_APPROVAL: 'warn',
  APPROVED: 'good',
  REJECTED: 'neutral',
  EXPIRED: 'neutral',
  SUPERSEDED: 'neutral',
  RESEARCH_REQUESTED: 'info',
}
const liquidityLabels = {
  PASS: 'Sufficient',
  WARN: 'Thin',
  FAIL: 'Too low',
  UNKNOWN: 'Not known',
} as const
const readinessLabels = { READY: 'Ready', NOT_READY: 'Not ready', UNKNOWN: 'Not known' } as const

type ProposalCardProps = Omit<ProposalListProps, 'proposals'> & { proposal: InvestmentProposal }

const ProposalCard: React.FunctionComponent<ProposalCardProps> = ({
  proposal,
  canDecide,
  onDecide,
  onProjectOpen,
  onResearchOpen,
}) => {
  const [dialog, setDialog] = useState<'approve' | 'reject' | 'research' | null>(null)
  const status = proposalStatusAt(proposal, new Date())
  // Names the exact content on screen; the server refuses anything else.
  const target = {
    type: 'decideProposal',
    proposalId: proposal.id,
    version: proposal.version,
    parametersHash: proposal.parametersHash,
  } as const
  const token = proposal.tokenSymbol ?? 'Token'

  return (
    <Panel aria-label={`Proposal for ${proposal.projectName}`}>
      <Stack spacing={2}>
        <Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'baseline' }}>
            <NameButton type="button" onClick={() => onProjectOpen(proposal.projectId)}>
              {proposal.projectName}
            </NameButton>
            <Tag tone={statusTones[status]}>{proposalStatusLabels[status]}</Tag>
          </Box>
          <Typography variant="body2" color="text.secondary">
            Version {proposal.version}, created {formatDateTime(proposal.createdAt)}, valid until{' '}
            {formatDateTime(proposal.expiresAt)}
          </Typography>
          {proposal.decidedAt !== undefined ? (
            <Typography variant="body2">
              Decided {formatDateTime(proposal.decidedAt)}
              {proposal.decisionReason !== undefined ? `: ${proposal.decisionReason}` : ''}
            </Typography>
          ) : null}
        </Box>
        <Typography sx={{ whiteSpace: 'pre-line' }}>{proposal.thesis}</Typography>
        <FactGrid>
          <div>
            <dt>Budget</dt>
            <dd>{formatUsd(proposal.budgetUsd)}</dd>
          </div>
          <div>
            <dt>Position size</dt>
            <dd>{proposal.positionSizePct}% of the portfolio</dd>
          </div>
          <div>
            <dt>Horizon</dt>
            <dd>{horizonLabels[proposal.horizon]}</dd>
          </div>
          <div>
            <dt>Token</dt>
            <dd>
              {token} on {readable(proposal.chain)}
            </dd>
          </div>
          <div>
            <dt>Contract</dt>
            <dd>{proposal.contractAddress ?? 'Native coin'}</dd>
          </div>
          <div>
            <dt>Liquidity check</dt>
            <dd>
              {liquidityLabels[proposal.liquidityCheck.status]}. {proposal.liquidityCheck.reason}
            </dd>
          </div>
          <div>
            <dt>Trading readiness</dt>
            <dd>
              {readinessLabels[proposal.tradingReadiness.status]}.{' '}
              {proposal.tradingReadiness.reason}
            </dd>
          </div>
        </FactGrid>
        <ScoreStrip scores={proposal} />
        <Box>
          <Typography variant="h3">Why this size and time</Typography>
          <Typography variant="body2">{proposal.rationale}</Typography>
          {proposal.entryConditions !== undefined ? (
            <Typography variant="body2">Entry: {proposal.entryConditions}</Typography>
          ) : null}
        </Box>
        <TwoColumns>
          <Lines title="Opportunities" items={proposal.opportunities} />
          <Lines title="Risks" items={proposal.risks} />
          <Lines title="The thesis is wrong if" items={proposal.invalidationConditions} />
        </TwoColumns>
        <Button
          type="button"
          onClick={() => onResearchOpen(proposal.researchRunId)}
          sx={{ alignSelf: 'start', px: 0 }}
        >
          Open the research behind it
        </Button>
        {status === 'PENDING_APPROVAL' && canDecide ? (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            <Button type="button" variant="contained" onClick={() => setDialog('approve')}>
              Approve investment
            </Button>
            <Button type="button" variant="outlined" onClick={() => setDialog('research')}>
              Request further research
            </Button>
            <Button type="button" color="error" onClick={() => setDialog('reject')}>
              Reject investment
            </Button>
          </Box>
        ) : null}
      </Stack>
      {dialog === 'approve' ? (
        <ApproveDialog
          proposal={proposal}
          onConfirm={() => onDecide({ ...target, decision: 'APPROVE' })}
          onDismiss={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'reject' ? (
        <TextDecisionDialog
          title={`Reject the proposal for ${proposal.projectName}?`}
          description="The project stays open. Your reason is stored and Grok can read it."
          fieldLabel="Reason"
          confirmLabel="Reject proposal"
          onConfirm={(reason) => onDecide({ ...target, decision: 'REJECT', reason })}
          onDismiss={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'research' ? (
        <TextDecisionDialog
          title={`More research on ${proposal.projectName}`}
          description="This proposal is withdrawn. Grok gets your question first."
          fieldLabel="Question"
          confirmLabel="Request research"
          onConfirm={(question) =>
            onDecide({
              type: 'requestResearch',
              projectId: proposal.projectId,
              proposalId: proposal.id,
              question,
            })
          }
          onDismiss={() => setDialog(null)}
        />
      ) : null}
    </Panel>
  )
}

const Lines: React.FunctionComponent<{ title: string; items: string[] }> = ({ title, items }) => (
  <Box>
    <Typography variant="h3">{title}</Typography>
    <PlainList>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </PlainList>
  </Box>
)

const ApproveDialog: React.FunctionComponent<{
  proposal: InvestmentProposal
  onConfirm: () => Promise<void>
  onDismiss: () => void
}> = ({ proposal, onConfirm, onDismiss }) => {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async (): Promise<void> => {
    setPending(true)
    setError(null)
    try {
      await onConfirm()
      onDismiss()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nothing was saved.')
      setPending(false)
    }
  }

  return (
    <Dialog
      open
      onClose={pending ? undefined : onDismiss}
      aria-labelledby="approve-proposal-title"
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle id="approve-proposal-title">Approve this proposal?</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5}>
          <Typography>
            {formatUsd(proposal.budgetUsd)} ({proposal.positionSizePct}% of the portfolio) in{' '}
            {proposal.tokenSymbol ?? proposal.projectName} on {readable(proposal.chain)}.
          </Typography>
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
            Contract: {proposal.contractAddress ?? 'native coin'}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Your approval covers version {proposal.version} only. Nothing is bought: this app cannot
            place transactions.
          </Typography>
          {error !== null ? <Alert severity="error">{error}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button type="button" disabled={pending} onClick={onDismiss}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="contained"
          disabled={pending}
          onClick={() => {
            void handleConfirm()
          }}
        >
          {pending ? 'Saving…' : 'Approve proposal'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
