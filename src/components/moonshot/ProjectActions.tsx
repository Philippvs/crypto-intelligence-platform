import type * as React from 'react'
import { useState } from 'react'
import { Alert, Box, Button } from '@mui/material'

import type { MoonshotDecisionInput } from '../../data/moonshotApi'
import type { MoonshotProject } from '../../data/moonshotSchemas'
import { availableActions } from '../../data/moonshotViews'
import { TextDecisionDialog } from './TextDecisionDialog'

export type ProjectActionsProps = {
  project: MoonshotProject
  /** Rejects with the reason when nothing was saved. */
  onDecide: (input: MoonshotDecisionInput) => Promise<void>
}

export const ProjectActions: React.FunctionComponent<ProjectActionsProps> = ({
  project,
  onDecide,
}) => {
  const [dialog, setDialog] = useState<'reject' | 'research' | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const actions = availableActions(project)
  const projectId = project.id

  const decideNow = async (input: MoonshotDecisionInput): Promise<void> => {
    setPending(true)
    setError(null)
    try {
      await onDecide(input)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nothing was saved.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {actions.approve ? (
          <Button
            type="button"
            size="small"
            variant="contained"
            disabled={pending}
            onClick={() => {
              void decideNow({ type: 'approveProject', projectId })
            }}
          >
            Approve for research
          </Button>
        ) : null}
        {actions.requestMore ? (
          <Button
            type="button"
            size="small"
            variant="contained"
            disabled={pending}
            onClick={() => setDialog('research')}
          >
            Request further research
          </Button>
        ) : null}
        <Button
          type="button"
          size="small"
          variant="outlined"
          disabled={pending}
          onClick={() => {
            void decideNow({ type: 'setWatchlist', projectId, watchlisted: !project.watchlisted })
          }}
        >
          {project.watchlisted ? 'Remove from watchlist' : 'Add to watchlist'}
        </Button>
        {actions.reject ? (
          <Button
            type="button"
            size="small"
            color="error"
            disabled={pending}
            onClick={() => setDialog('reject')}
          >
            Reject
          </Button>
        ) : null}
      </Box>
      {error !== null ? (
        <Alert severity="error" sx={{ mt: 1 }}>
          {error}
        </Alert>
      ) : null}
      {dialog === 'reject' ? (
        <TextDecisionDialog
          title={`Reject ${project.name}?`}
          description="The project and its data stay stored. Active research and an open proposal end."
          fieldLabel="Reason"
          confirmLabel="Reject project"
          onConfirm={(reason) => onDecide({ type: 'rejectProject', projectId, reason })}
          onDismiss={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'research' ? (
        <TextDecisionDialog
          title={`More research on ${project.name}`}
          description="Grok gets your question first. An open proposal is withdrawn."
          fieldLabel="Question"
          confirmLabel="Request research"
          onConfirm={(question) => onDecide({ type: 'requestResearch', projectId, question })}
          onDismiss={() => setDialog(null)}
        />
      ) : null}
    </Box>
  )
}
