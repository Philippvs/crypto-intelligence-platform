import type * as React from 'react'
import { useState } from 'react'
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'

import type { PaperAccount, PaperPosition } from '../../data/paperTradingSchemas'

export type CreateOrderDialogProps = {
  open: boolean
  account: PaperAccount
  positions: PaperPosition[]
  submitting: boolean
  onClose: () => void
  /** Rejects with the reason when the order is not accepted. */
  onSubmit: (input: {
    symbol: string
    side: 'BUY' | 'SELL'
    limitPrice: string
    quantity: string
  }) => Promise<void>
}

function estimate(input: {
  side: 'BUY' | 'SELL'
  limitPrice: string
  quantity: string
  feeRate: string
}): { notional: string; fee: string; total: string } | null {
  const price = Number(input.limitPrice)
  const qty = Number(input.quantity)
  const feeRate = Number(input.feeRate)
  if (![price, qty, feeRate].every((n) => Number.isFinite(n) && n > 0)) return null
  const notional = price * qty
  const fee = notional * feeRate
  const total = input.side === 'BUY' ? notional + fee : notional - fee
  return {
    notional: notional.toFixed(8).replace(/\.?0+$/, ''),
    fee: fee.toFixed(8).replace(/\.?0+$/, ''),
    total: total.toFixed(8).replace(/\.?0+$/, ''),
  }
}

export const CreateOrderDialog: React.FunctionComponent<CreateOrderDialogProps> = ({
  open,
  account,
  positions,
  submitting,
  onClose,
  onSubmit,
}) => {
  const [symbol, setSymbol] = useState(account.allowedPairs[0] ?? 'BTC/USDT')
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY')
  const [limitPrice, setLimitPrice] = useState('')
  const [quantity, setQuantity] = useState('')
  const [submitError, setSubmitError] = useState<string | null>(null)

  const summary = estimate({ side, limitPrice, quantity, feeRate: account.feeRate })
  const position = positions.find((row) => row.symbol === symbol)
  const availableQty = position
    ? Math.max(0, Number(position.quantity) - Number(position.reservedQuantity))
    : 0

  const handleClose = (): void => {
    setSubmitError(null)
    onClose()
  }

  const handleSubmit = async (): Promise<void> => {
    setSubmitError(null)
    try {
      await onSubmit({ symbol, side, limitPrice, quantity })
      handleClose()
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Order failed')
    }
  }

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
      <DialogTitle>New limit order</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <FormControl fullWidth>
            <InputLabel id="pair-label">Pair</InputLabel>
            <Select
              labelId="pair-label"
              label="Pair"
              value={symbol}
              onChange={(event) => setSymbol(event.target.value)}
            >
              {account.allowedPairs.map((pair) => (
                <MenuItem key={pair} value={pair}>
                  {pair}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl fullWidth>
            <InputLabel id="side-label">Side</InputLabel>
            <Select
              labelId="side-label"
              label="Side"
              value={side}
              onChange={(event) => setSide(event.target.value as 'BUY' | 'SELL')}
            >
              <MenuItem value="BUY">BUY</MenuItem>
              <MenuItem value="SELL">SELL</MenuItem>
            </Select>
          </FormControl>
          <TextField
            label="Limit price"
            value={limitPrice}
            onChange={(event) => setLimitPrice(event.target.value)}
            slotProps={{ htmlInput: { inputMode: 'decimal' } }}
          />
          <TextField
            label="Quantity"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            slotProps={{ htmlInput: { inputMode: 'decimal' } }}
          />
          <Typography
            variant="body2"
            sx={{ fontFamily: '"IBM Plex Mono", monospace', color: 'text.secondary' }}
          >
            Available cash: {account.availableCash} {account.currency}
            {side === 'SELL' ? ` · Available qty: ${availableQty}` : ''}
          </Typography>
          {summary ? (
            <Typography variant="body2" sx={{ fontFamily: '"IBM Plex Mono", monospace' }}>
              Notional {summary.notional} · Est. fee {summary.fee} ·{' '}
              {side === 'BUY' ? 'Total cost' : 'Est. proceeds'} {summary.total}
            </Typography>
          ) : null}
          {submitError !== null ? <Alert severity="error">{submitError}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button type="button" onClick={handleClose}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="contained"
          disabled={submitting || !summary}
          onClick={() => {
            void handleSubmit()
          }}
        >
          Confirm order
        </Button>
      </DialogActions>
    </Dialog>
  )
}
