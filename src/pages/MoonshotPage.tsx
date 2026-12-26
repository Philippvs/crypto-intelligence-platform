import type * as React from 'react'
import { Alert, Box, MenuItem, Tab, Tabs, TextField, Typography } from '@mui/material'

import { CoinTable } from '../components/moonshot/CoinTable'
import { DataCheckNote } from '../components/moonshot/DataCheckNote'
import { LastSearch } from '../components/moonshot/LastSearch'
import { MoonshotFrame } from '../components/moonshot/MoonshotFrame'
import { OutcomeNote } from '../components/moonshot/OutcomeNote'
import { SegmentSwitch } from '../components/moonshot/SegmentSwitch'
import { DeskTitle } from '../components/setups/setups.styles'
import type { CoinSegment } from '../data/moonshotSchemas'
import {
  coinLists,
  coinOrders,
  isInList,
  selectCoins,
  selectSegment,
  type CoinList,
  type CoinOrder,
} from '../data/moonshotViews'
import { useCanEditMoonshot } from '../hooks/useCanEditMoonshot'
import { useChangeMoonshotCoin } from '../hooks/useChangeMoonshotCoin'
import { useMoonshotOverview } from '../hooks/useMoonshotOverview'

const listLabels: Readonly<Record<CoinList, string>> = {
  all: 'All',
  validated: 'Validated',
  watchlist: 'Watchlist',
  favorites: 'Favorites',
  hidden: 'Hidden',
}
const orderLabels: Readonly<Record<CoinOrder, string>> = {
  score: 'Best score',
  newest: 'Newest',
  marketCap: 'Smallest market cap',
}
const emptyTexts: Readonly<Record<CoinList, string>> = {
  all: 'No coins yet.',
  validated: 'No coin meets all requirements yet. Only the best few do. Look at the watchlist.',
  watchlist: 'No coins on the watchlist.',
  favorites: 'No favorites yet. Choose the star next to a coin.',
  hidden: 'No hidden coins.',
}

export type MoonshotPageProps = {
  userId: string | null
  segment: CoinSegment
  list: CoinList
  order: CoinOrder
  onSegmentChange: (segment: CoinSegment) => void
  onListChange: (list: CoinList) => void
  onOrderChange: (order: CoinOrder) => void
  onCoinOpen: (coinId: string) => void
  onLoginClick: () => void
}

export const MoonshotPage: React.FunctionComponent<MoonshotPageProps> = ({
  userId,
  segment,
  list,
  order,
  onSegmentChange,
  onListChange,
  onOrderChange,
  onCoinOpen,
  onLoginClick,
}) => {
  const overview = useMoonshotOverview(userId !== null)
  const canEdit = useCanEditMoonshot(userId)
  const change = useChangeMoonshotCoin()
  const { coins, lastSearch, dataCheck } = selectSegment(
    overview.data ?? { coins: [], searches: [], dataCheck: null },
    segment,
  )
  const outcomes = overview.data?.outcomes?.segments.find((entry) => entry.segment === segment)
  const visible = selectCoins(coins, list, order)
  const unreadable = overview.data?.unreadable ?? 0

  return (
    <MoonshotFrame
      signedIn={userId !== null}
      loading={overview.isPending}
      error={overview.data === undefined ? (overview.error?.message ?? null) : null}
      onLoginClick={onLoginClick}
    >
      <Box>
        <DeskTitle variant="h1" sx={{ mb: 1 }}>
          Moonshot Lab
        </DeskTitle>
        <SegmentSwitch segment={segment} onChange={onSegmentChange} />
        <LastSearch search={lastSearch} />
        {dataCheck === null ? null : <DataCheckNote check={dataCheck} onCoinOpen={onCoinOpen} />}
        {outcomes === undefined ? null : <OutcomeNote outcomes={outcomes} />}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'space-between' }}>
        <Tabs
          value={list}
          onChange={(_event, next: CoinList) => onListChange(next)}
          aria-label="Lists of coins"
          variant="scrollable"
          allowScrollButtonsMobile
          sx={{ minWidth: 0, maxWidth: '100%' }}
        >
          {coinLists.map((id) => (
            <Tab
              key={id}
              value={id}
              label={`${listLabels[id]} (${coins.filter((coin) => isInList(coin, id)).length})`}
            />
          ))}
        </Tabs>
        <TextField
          select
          size="small"
          label="Sort by"
          value={order}
          onChange={(event) => {
            const next = coinOrders.find((id) => id === event.target.value)
            if (next !== undefined) onOrderChange(next)
          }}
          sx={{ minWidth: 190 }}
        >
          {coinOrders.map((id) => (
            <MenuItem key={id} value={id}>
              {orderLabels[id]}
            </MenuItem>
          ))}
        </TextField>
      </Box>
      {change.error !== null ? <Alert severity="error">{change.error.message}</Alert> : null}
      {unreadable > 0 ? (
        <Alert severity="warning">
          {unreadable === 1 ? 'One stored coin' : `${unreadable} stored coins`} cannot be shown,
          because the format is unknown.
        </Alert>
      ) : null}
      {visible.length === 0 ? (
        <Typography color="text.secondary">
          {emptyTexts[coins.length === 0 ? 'all' : list]}
        </Typography>
      ) : (
        <CoinTable
          coins={visible}
          now={overview.dataUpdatedAt}
          canEdit={canEdit.data === true}
          busyCoinId={change.isPending ? change.variables.coinId : null}
          onCoinOpen={onCoinOpen}
          onMark={(coinId, mark) => change.mutate({ type: 'mark', coinId, mark })}
        />
      )}
    </MoonshotFrame>
  )
}
