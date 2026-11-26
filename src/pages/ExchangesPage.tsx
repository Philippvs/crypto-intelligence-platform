import type * as React from 'react'
import { useState } from 'react'
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'

import type { ExchangeVenue } from '../data/exchangeSchemas'
import { useCreateExchange } from '../hooks/useCreateExchange'
import { useExchanges } from '../hooks/useExchanges'

export type ExchangesPageProps = {
  userId: string | null
  onLoginClick: () => void
  onBackToSetupsClick: () => void
}

export const ExchangesPage: React.FunctionComponent<ExchangesPageProps> = ({
  userId,
  onLoginClick,
  onBackToSetupsClick,
}) => {
  const exchangesQuery = useExchanges(userId)
  const createExchange = useCreateExchange(userId)
  const [label, setLabel] = useState('OKX spot')
  const [venue, setVenue] = useState<ExchangeVenue>('okx')

  if (userId === null) {
    return (
      <Alert severity="info">
        Sign in to manage exchanges.{' '}
        <Box
          component="button"
          onClick={onLoginClick}
          sx={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline' }}
        >
          Sign in
        </Box>
      </Alert>
    )
  }

  return (
    <Stack spacing={3} sx={{ maxWidth: 520 }}>
      <Box>
        <Typography
          sx={{
            fontFamily: '"Fraunces", Georgia, serif',
            fontSize: '1.75rem',
            fontWeight: 550,
            letterSpacing: '-0.02em',
          }}
        >
          Exchanges
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5 }}>
          Preview connections only. API keys are not stored yet — live OKX comes next.
        </Typography>
      </Box>

      <Box
        sx={{
          border: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
          p: 2,
          display: 'grid',
          gap: 1.5,
        }}
      >
        <Typography sx={{ fontFamily: '"Fraunces", Georgia, serif', fontWeight: 550 }}>
          Add exchange
        </Typography>
        <FormControl fullWidth size="small">
          <InputLabel id="venue-label">Venue</InputLabel>
          <Select
            labelId="venue-label"
            label="Venue"
            value={venue}
            onChange={(event) => setVenue(event.target.value as ExchangeVenue)}
          >
            <MenuItem value="okx">OKX</MenuItem>
            <MenuItem value="paper">Paper</MenuItem>
          </Select>
        </FormControl>
        <TextField
          label="Label"
          size="small"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
        />
        <Button
          type="button"
          variant="contained"
          disabled={createExchange.isPending || label.trim().length === 0}
          onClick={() => {
            createExchange.mutate(
              { venue, label: label.trim(), quoteCurrency: 'USDT' },
              {
                onSuccess: () => setLabel('OKX spot'),
              },
            )
          }}
        >
          Save preview link
        </Button>
        {createExchange.isError ? (
          <Alert severity="error">
            {createExchange.error instanceof Error
              ? createExchange.error.message
              : 'Could not save exchange'}
          </Alert>
        ) : null}
        {createExchange.isSuccess ? (
          <Alert severity="success">Saved. You can pick it in Open trade.</Alert>
        ) : null}
      </Box>

      <Box>
        <Typography sx={{ fontFamily: '"Fraunces", Georgia, serif', fontWeight: 550, mb: 1 }}>
          Your exchanges
        </Typography>
        {exchangesQuery.isLoading ? (
          <Typography color="text.secondary">Loading…</Typography>
        ) : exchangesQuery.isError ? (
          <Alert severity="error">
            {exchangesQuery.error instanceof Error
              ? exchangesQuery.error.message
              : 'Could not load exchanges'}
          </Alert>
        ) : (exchangesQuery.data ?? []).length === 0 ? (
          <Typography color="text.secondary">None yet. Add OKX above.</Typography>
        ) : (
          <Stack spacing={1}>
            {(exchangesQuery.data ?? []).map((row) => (
              <Box
                key={row.id}
                sx={{
                  border: 1,
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                  px: 1.5,
                  py: 1,
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 1,
                  fontFamily: '"IBM Plex Mono", monospace',
                  fontSize: '0.85rem',
                }}
              >
                <span>
                  {row.label} · {row.venue.toUpperCase()}
                </span>
                <span style={{ opacity: 0.7 }}>{row.mode}</span>
              </Box>
            ))}
          </Stack>
        )}
      </Box>

      <Button type="button" onClick={onBackToSetupsClick} sx={{ alignSelf: 'start' }}>
        Back to setups
      </Button>
    </Stack>
  )
}
