import type * as React from 'react'
import { Button, Stack } from '@mui/material'

import type { CoinMark, MoonshotCoin } from '../../data/moonshotSchemas'

export type CoinMarkButtonsProps = {
  coin: MoonshotCoin
  busy: boolean
  onMark: (mark: CoinMark) => void
}

/** Favorite and hide. A hidden coin only offers the way back. */
export const CoinMarkButtons: React.FunctionComponent<CoinMarkButtonsProps> = ({
  coin,
  busy,
  onMark,
}) => {
  if (coin.mark === 'HIDDEN') {
    return (
      <Button
        type="button"
        size="small"
        disabled={busy}
        aria-label={`Show ${coin.name} again`}
        onClick={() => onMark('NONE')}
      >
        Show again
      </Button>
    )
  }
  const isFavorite = coin.mark === 'FAVORITE'
  return (
    <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
      <Button
        type="button"
        size="small"
        disabled={busy}
        aria-pressed={isFavorite}
        aria-label={`Favorite ${coin.name}`}
        title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        onClick={() => onMark(isFavorite ? 'NONE' : 'FAVORITE')}
        sx={{ minWidth: 36, fontSize: '1.5rem', lineHeight: 1 }}
      >
        {isFavorite ? '★' : '☆'}
      </Button>
      <Button
        type="button"
        size="small"
        color="inherit"
        disabled={busy}
        aria-label={`Hide ${coin.name}`}
        title="Hide. Grok will not add it again."
        onClick={() => onMark('HIDDEN')}
        sx={{ minWidth: 36 }}
      >
        Hide
      </Button>
    </Stack>
  )
}
