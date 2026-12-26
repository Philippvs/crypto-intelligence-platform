import type * as React from 'react'
import { useState } from 'react'
import { Alert, Box, Button, Link, Stack, TextField, Typography } from '@mui/material'

import type { CoinNote } from '../../data/moonshotSchemas'
import { splitLinks } from '../../data/moonshotViews'
import { NoteText, Panel } from './moonshot.styles'
import { formatDateTime } from './moonshotLabels'

const LinkedText: React.FunctionComponent<{ text: string }> = ({ text }) => (
  <NoteText>
    {splitLinks(text).map((part, index) =>
      part.href === undefined ? (
        part.text
      ) : (
        <Link key={index} href={part.href} target="_blank" rel="noopener noreferrer">
          {part.text}
        </Link>
      ),
    )}
  </NoteText>
)

function savedBy({ author, savedAt }: CoinNote): string {
  return `${author === 'chatgpt' ? 'ChatGPT' : 'You'}, ${formatDateTime(savedAt)}`
}

export type CoinNotePanelProps = {
  note: CoinNote | null
  olderNotes: readonly CoinNote[]
  canEdit: boolean
  /** Rejects with the reason when nothing was saved. */
  onSave: (text: string, baseVersion: number) => Promise<void>
}

export const CoinNotePanel: React.FunctionComponent<CoinNotePanelProps> = ({
  note,
  olderNotes,
  canEdit,
  onSave,
}) => {
  /** Null while reading. Remembers the version that the text is based on. */
  const [draft, setDraft] = useState<{ text: string; baseVersion: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const version = note?.version ?? 0
  const text = note?.text ?? ''

  const edit = (start: string): void => {
    setError(null)
    setDraft({ text: start, baseVersion: version })
  }

  const save = async (): Promise<void> => {
    if (draft === null) return
    setSaving(true)
    setError(null)
    try {
      await onSave(draft.text, draft.baseVersion)
      setDraft(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nothing was saved.')
    } finally {
      setSaving(false)
    }
  }

  const changedMeanwhile = draft !== null && draft.baseVersion !== version

  return (
    <Panel aria-labelledby="note-title" sx={{ order: 1 }}>
      <Stack spacing={1.5}>
        <Typography id="note-title" variant="h2">
          Note
        </Typography>
        {error !== null ? <Alert severity="error">{error}</Alert> : null}
        {changedMeanwhile ? (
          <Alert
            severity="warning"
            action={
              <Button
                type="button"
                color="inherit"
                size="small"
                onClick={() => {
                  setError(null)
                  setDraft({ text: draft.text, baseVersion: version })
                }}
              >
                Keep my text
              </Button>
            }
          >
            The note changed while you were writing. The newest version is below your text: copy
            what you need from it, then choose “Keep my text” and save.
          </Alert>
        ) : null}
        {draft !== null ? (
          <>
            <TextField
              label="Your note"
              value={draft.text}
              onChange={(event) => setDraft({ ...draft, text: event.target.value })}
              multiline
              minRows={6}
              maxRows={24}
              fullWidth
              autoFocus
              slotProps={{ htmlInput: { maxLength: 20_000 } }}
            />
            <Stack direction="row" spacing={1}>
              <Button
                type="button"
                variant="contained"
                disabled={saving || changedMeanwhile}
                onClick={() => void save()}
              >
                {saving ? 'Saving…' : 'Save note'}
              </Button>
              <Button type="button" disabled={saving} onClick={() => setDraft(null)}>
                Cancel
              </Button>
            </Stack>
          </>
        ) : null}
        {draft === null || changedMeanwhile ? (
          text === '' ? (
            <Typography color="text.secondary">
              No note yet. Write one, or ask ChatGPT to research this coin and save what it finds.
            </Typography>
          ) : (
            <>
              <LinkedText text={text} />
              {note !== null ? (
                <Typography variant="body2" color="text.secondary">
                  {savedBy(note)}
                </Typography>
              ) : null}
            </>
          )
        ) : null}
        {draft === null && canEdit ? (
          <Button
            type="button"
            variant="outlined"
            onClick={() => edit(text)}
            sx={{ alignSelf: 'start' }}
          >
            {text === '' ? 'Write note' : 'Edit note'}
          </Button>
        ) : null}
        {olderNotes.length > 0 ? (
          <Box component="details" sx={{ '& summary': { cursor: 'pointer' } }}>
            <summary>Older versions ({olderNotes.length})</summary>
            <Stack spacing={2} sx={{ mt: 1.5 }}>
              {olderNotes.map((older) => (
                <Box key={older.version}>
                  <Typography variant="body2" color="text.secondary">
                    {savedBy(older)}
                  </Typography>
                  <LinkedText text={older.text === '' ? '(empty)' : older.text} />
                  {canEdit && draft === null ? (
                    <Button type="button" size="small" onClick={() => edit(older.text)}>
                      Use this version
                    </Button>
                  ) : null}
                </Box>
              ))}
            </Stack>
          </Box>
        ) : null}
      </Stack>
    </Panel>
  )
}
