import type * as React from 'react'
import { Alert, Box, Button, Link, Stack, Typography } from '@mui/material'

import { CoinCheckPanel } from '../components/moonshot/CoinCheckPanel'
import { CoinFiguresPanel } from '../components/moonshot/CoinFiguresPanel'
import { CoinMarkButtons } from '../components/moonshot/CoinMarkButtons'
import { CoinNotePanel } from '../components/moonshot/CoinNotePanel'
import { CoinResearch } from '../components/moonshot/CoinResearch'
import { CoinLayout } from '../components/moonshot/moonshot.styles'
import { chainLabel, segmentLabels } from '../components/moonshot/moonshotLabels'
import { MoonshotFrame } from '../components/moonshot/MoonshotFrame'
import { DeskTitle } from '../components/setups/setups.styles'
import { useCanEditMoonshot } from '../hooks/useCanEditMoonshot'
import { useChangeMoonshotCoin } from '../hooks/useChangeMoonshotCoin'
import { useMoonshotCoin } from '../hooks/useMoonshotCoin'

const LINK_LABELS = { website: 'Website', x: 'X', github: 'GitHub', docs: 'Docs' } as const
const LINK_KEYS = ['website', 'x', 'github', 'docs'] as const

export type MoonshotCoinPageProps = {
  userId: string | null
  coinId: string
  onBack: () => void
  onLoginClick: () => void
}

export const MoonshotCoinPage: React.FunctionComponent<MoonshotCoinPageProps> = ({
  userId,
  coinId,
  onBack,
  onLoginClick,
}) => {
  const query = useMoonshotCoin(coinId, userId !== null)
  const canEdit = useCanEditMoonshot(userId).data === true
  const change = useChangeMoonshotCoin()
  const saveNote = useChangeMoonshotCoin()
  const coin = query.data?.coin

  return (
    <MoonshotFrame
      signedIn={userId !== null}
      loading={query.isPending}
      error={query.data === undefined ? (query.error?.message ?? null) : null}
      onLoginClick={onLoginClick}
    >
      <Button type="button" onClick={onBack} sx={{ alignSelf: 'start' }}>
        ← All coins
      </Button>
      {coin === undefined ? (
        <Typography>This coin does not exist.</Typography>
      ) : (
        <>
          <Stack spacing={1}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
              <DeskTitle variant="h1" sx={{ flexGrow: 1, overflowWrap: 'anywhere' }}>
                {coin.name}
              </DeskTitle>
              {canEdit ? (
                <CoinMarkButtons
                  coin={coin}
                  busy={change.isPending}
                  onMark={(mark) => change.mutate({ type: 'mark', coinId, mark })}
                />
              ) : null}
            </Box>
            <Typography sx={{ maxWidth: '46rem' }}>{coin.description}</Typography>
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              {coin.symbol} on {chainLabel(coin.chain)}: <code>{coin.contractAddress}</code>
            </Typography>
            <Typography variant="body2">Group: {segmentLabels[coin.segment]}</Typography>
            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 2 }}>
              {LINK_KEYS.map((key) => {
                const href = coin.links[key]
                return href === undefined ? null : (
                  <Link key={key} href={href} target="_blank" rel="noopener noreferrer">
                    {LINK_LABELS[key]}
                  </Link>
                )
              })}
            </Stack>
          </Stack>
          {change.error !== null ? <Alert severity="error">{change.error.message}</Alert> : null}
          <CoinCheckPanel coin={coin} />
          <CoinLayout>
            <div>
              <CoinResearch coin={coin} />
            </div>
            <div>
              <CoinNotePanel
                key={coin.id}
                note={coin.note}
                olderNotes={query.data?.olderNotes ?? []}
                canEdit={canEdit}
                onSave={async (text, baseVersion) => {
                  await saveNote.mutateAsync({ type: 'note', coinId, text, baseVersion })
                }}
              />
              <CoinFiguresPanel
                coin={coin}
                canEdit={canEdit}
                refreshing={change.isPending && change.variables.type === 'refresh'}
                onRefresh={() => change.mutate({ type: 'refresh', coinId })}
              />
            </div>
          </CoinLayout>
        </>
      )}
    </MoonshotFrame>
  )
}
