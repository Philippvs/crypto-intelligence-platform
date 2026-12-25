import type * as React from 'react'
import { useState } from 'react'
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material'

export type TextDecisionDialogProps = {
  title: string
  description: string
  fieldLabel: string
  confirmLabel: string
  /** Rejects with the reason when nothing was saved. */
  onConfirm: (text: string) => Promise<void>
  onDismiss: () => void
}

/** Mount per decision. Asks for the text that is stored with it. */
export const TextDecisionDialog: React.FunctionComponent<TextDecisionDialogProps> = ({
  title,
  description,
  fieldLabel,
  confirmLabel,
  onConfirm,
  onDismiss,
}) => {
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async (): Promise<void> => {
    setPending(true)
    setError(null)
    try {
      await onConfirm(text.trim())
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
      aria-labelledby="text-decision-title"
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle id="text-decision-title">{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography>{description}</Typography>
          <TextField
            label={fieldLabel}
            value={text}
            onChange={(event) => setText(event.target.value)}
            multiline
            minRows={2}
            fullWidth
            slotProps={{ htmlInput: { maxLength: 1000 } }}
          />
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
          disabled={pending || text.trim().length === 0}
          onClick={() => {
            void handleConfirm()
          }}
        >
          {pending ? 'Saving…' : confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
