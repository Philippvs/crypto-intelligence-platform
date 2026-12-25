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
  Typography,
} from '@mui/material'

import type { ClosePaperPositionResult, PaperPosition } from '../../data/paperTradingSchemas'
import { formatMoney } from '../formatMoney'
import { formatPrice } from '../formatPrice'

export type ClosePositionDialogProps = {
  position: PaperPosition
  /** Open orders that end together with the position. */
  endedOrderCount: number
  /** Rejects with the reason when nothing was closed. */
  onConfirm: () => Promise<ClosePaperPositionResult>
  onDismiss: () => void
}

function outcomeText(result: ClosePaperPositionResult, asset: string): string {
  if (result.outcome === 'ALREADY_CLOSED') {
    return `Your ${asset} was already sold by an earlier order, for example the stop or a take-profit. The Trades tab shows the price.`
  }
  const { fill, cancelledOrders } = result
  const sold = `Sold at ${formatPrice(Number(fill.price))} for ${formatMoney(fill.notional)}, fee ${formatMoney(fill.fee)}.`
  if (cancelledOrders === 0) return sold
  return `${sold} ${cancelledOrders} open ${cancelledOrders === 1 ? 'order was' : 'orders were'} cancelled.`
}

/** Mount per position: it keeps the outcome after the position itself is gone. */
export const ClosePositionDialog: React.FunctionComponent<ClosePositionDialogProps> = ({
  position,
  endedOrderCount,
  onConfirm,
  onDismiss,
}) => {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ClosePaperPositionResult | null>(null)
  // Cached rows disappear after closing, so the texts must not depend on fresh props.
  const [endedCount] = useState(endedOrderCount)
  const [asset, quote] = position.symbol.split('/')
  const quantity = Number(position.quantity).toLocaleString('en-US', {
    maximumSignificantDigits: 6,
  })

  const handleConfirm = async (): Promise<void> => {
    setPending(true)
    setError(null)
    try {
      setResult(await onConfirm())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The position was not closed.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open
      onClose={pending ? undefined : onDismiss}
      aria-labelledby="close-position-title"
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle id="close-position-title">
        {result === null ? `Close ${asset} position?` : `${asset} position closed`}
      </DialogTitle>
      <DialogContent>
        {result !== null ? (
          <Typography>{outcomeText(result, asset)}</Typography>
        ) : (
          <Stack spacing={1.5}>
            <Typography>
              This sells {quantity} {asset} at the current price. At the last known price that is
              about {formatMoney(position.marketValue)} {quote}.
            </Typography>
            {endedCount > 0 ? (
              <Typography>
                It also cancels {endedCount} open {endedCount === 1 ? 'order' : 'orders'} of this
                trade, such as the stop, take-profits, and remaining buys.
              </Typography>
            ) : null}
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              If your stop or a take-profit was reached since the last refresh, that sale counts
              first.
            </Typography>
            {error !== null ? <Alert severity="error">{error}</Alert> : null}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        {result !== null ? (
          <Button type="button" variant="contained" onClick={onDismiss}>
            Done
          </Button>
        ) : (
          <>
            <Button type="button" disabled={pending} onClick={onDismiss}>
              Keep position
            </Button>
            <Button
              type="button"
              variant="contained"
              disabled={pending}
              onClick={() => {
                void handleConfirm()
              }}
            >
              {pending ? 'Closing…' : 'Close position'}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  )
}
