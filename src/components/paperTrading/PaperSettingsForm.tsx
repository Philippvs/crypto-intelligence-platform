import type * as React from 'react'
import { useState } from 'react'
import { Alert, Box, Button, Chip, Stack, TextField, Typography } from '@mui/material'

import type { PaperAccount } from '../../data/paperTradingSchemas'

export type PaperSettingsFormProps = {
  /** Must be loaded: the form starts from its values. */
  account: PaperAccount
  saving: boolean
  errorMessage: string | null
  onSave: (input: { feeRate: string }) => void
}

export const PaperSettingsForm: React.FunctionComponent<PaperSettingsFormProps> = ({
  account,
  saving,
  errorMessage,
  onSave,
}) => {
  const [feeRate, setFeeRate] = useState(account.feeRate)

  return (
    <Stack spacing={2} sx={{ maxWidth: 480 }}>
      <Typography variant="body2" color="text.secondary">
        Currency is fixed at account creation ({account.currency}). Fee rate is a configurable
        placeholder — not an exchange-advertised schedule.
      </Typography>
      <TextField
        label="Fee rate"
        value={feeRate}
        onChange={(event) => setFeeRate(event.target.value)}
        helperText="e.g. 0.001 = 0.1%"
      />
      <Box>
        <Typography variant="body2">Coins</Typography>
        <Typography variant="body2" color="text.secondary">
          You can trade any coin with market data. New ones are added here automatically.
        </Typography>
        <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap', mt: 1 }}>
          {account.allowedPairs.map((pair) => (
            <Chip key={pair} label={pair} size="small" variant="outlined" />
          ))}
        </Stack>
      </Box>
      <Typography variant="body2" color="text.secondary">
        Market data: Binance, or OKX for coins Binance does not trade · Timeframe: 15m
      </Typography>
      {errorMessage !== null ? (
        <Alert severity="error">Settings not saved: {errorMessage}</Alert>
      ) : null}
      <Button
        type="button"
        variant="contained"
        disabled={saving}
        onClick={() => onSave({ feeRate })}
        sx={{ alignSelf: 'start' }}
      >
        Save settings
      </Button>
    </Stack>
  )
}
