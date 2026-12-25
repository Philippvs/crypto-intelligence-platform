import type * as React from 'react'
import { useId, useState } from 'react'
import { Alert, Box, Popover, Typography } from '@mui/material'

import type { ExchangeDocument } from '../../data/exchangeSchemas'
import type {
  SubmitSpotOrderPlanInput,
  SubmitSpotOrderPlanResult,
} from '../../data/submitSpotOrderPlan'
import {
  estimateTradeProfit,
  formatProfitPctRange,
  formatRewardRiskRange,
} from '../../data/estimateTradeProfit'
import type { SpotPriceResult } from '../../data/getSpotPrice'
import { isStopBreached } from '../../data/isStopBreached'
import {
  describeTrades,
  findRelatedTrades,
  hasRelatedTrade,
  type SetupTrade,
} from '../../data/setupTrades'
import type { SetupDirection, TradeSetupDocument } from '../../data/tradeSetupSchemas'
import { SegmentButton, SegmentRow } from '../intelligence/workspace.styles'
import { OpenTradeDialog } from './OpenTradeDialog'
import { SetupLadder } from './SetupLadder'
import { rankSetupsForDesk, type RankedSetup } from './setupRank'
import {
  AssetBlock,
  AssetHeader,
  AssetName,
  ColLabel,
  Desk,
  DeskColHeader,
  DeskLead,
  DeskTable,
  DeskTitle,
  DistanceMark,
  FilterButton,
  MetaButton,
  MetaKey,
  MetaPanel,
  MetaRow,
  MetaVal,
  Mono,
  OpenTradeButton,
  RowActions,
  SetupRow,
  SideMark,
  SpotReadout,
} from './setups.styles'

const SIDE_OPTIONS: Array<{ value: SetupDirection | undefined; label: string }> = [
  { value: undefined, label: 'All' },
  { value: 'long', label: 'Long' },
  { value: 'short', label: 'Short' },
]

function formatPx(n: number): string {
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 })
  if (n >= 1) return n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
  return n.toPrecision(4)
}

function formatPct(n: number): string {
  if (!Number.isFinite(n)) return '—'
  const sign = n > 0 ? '+' : ''
  return `${sign}${n.toFixed(1)}%`
}

function formatWhen(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function groupByAsset(
  rows: RankedSetup[],
): Array<{ asset: string; spot: number | null; rows: RankedSetup[] }> {
  const order: string[] = []
  const map = new Map<string, RankedSetup[]>()
  for (const row of rows) {
    const existing = map.get(row.asset)
    if (existing === undefined) {
      map.set(row.asset, [row])
      order.push(row.asset)
    } else {
      existing.push(row)
    }
  }
  return order.map((asset) => {
    const group = map.get(asset) ?? []
    return { asset, spot: group[0]?.spot ?? null, rows: group }
  })
}

type SetupMetaProps = {
  setup: TradeSetupDocument
}

const SetupMeta: React.FunctionComponent<SetupMetaProps> = ({ setup }) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const panelId = useId()
  const open = anchor !== null

  return (
    <>
      <MetaButton
        type="button"
        aria-label={`Details for ${setup.asset} ${setup.direction}`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        i
      </MetaButton>
      <Popover
        id={panelId}
        open={open}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { borderRadius: 1, border: 1, borderColor: 'divider' } } }}
      >
        <MetaPanel>
          <MetaRow>
            <MetaKey>Status</MetaKey>
            <MetaVal>{setup.status}</MetaVal>
          </MetaRow>
          <MetaRow>
            <MetaKey>Confidence</MetaKey>
            <MetaVal>{setup.confidence}</MetaVal>
          </MetaRow>
          <MetaRow>
            <MetaKey>Geometry</MetaKey>
            <MetaVal>{setup.completeness}</MetaVal>
          </MetaRow>
          {setup.timeframe ? (
            <MetaRow>
              <MetaKey>Timeframe</MetaKey>
              <MetaVal>{setup.timeframe}</MetaVal>
            </MetaRow>
          ) : null}
          <MetaRow>
            <MetaKey>Source</MetaKey>
            <MetaVal>
              {setup.sourceChannel}
              {setup.sourceMessageIds.length > 0 ? ` · ${setup.sourceMessageIds.join(', ')}` : null}
            </MetaVal>
          </MetaRow>
          <MetaRow>
            <MetaKey>Signal</MetaKey>
            <MetaVal>{formatWhen(setup.sourceMessageAt)}</MetaVal>
          </MetaRow>
          <MetaRow>
            <MetaKey>Revision</MetaKey>
            <MetaVal>{setup.revision}</MetaVal>
          </MetaRow>
          {setup.note ? (
            <MetaRow>
              <MetaKey>Note</MetaKey>
              <MetaVal>{setup.note}</MetaVal>
            </MetaRow>
          ) : null}
        </MetaPanel>
      </Popover>
    </>
  )
}

type SetupLineProps = {
  setup: RankedSetup
  trades: SetupTrade[]
  onOpenTrade: (setup: RankedSetup) => void
}

const SetupLine: React.FunctionComponent<SetupLineProps> = ({ setup, trades, onOpenTrade }) => {
  const incomplete = setup.completeness === 'incomplete'
  const inZone = setup.position === 'inside'
  const canOpen = setup.direction === 'long'
  const stopBreached = isStopBreached(setup)
  const related = findRelatedTrades(setup, trades)
  const profit = estimateTradeProfit({
    direction: setup.direction,
    entryLow: setup.entryLow,
    entryHigh: setup.entryHigh,
    stop: setup.stop,
    targets: setup.targets,
  })

  return (
    <SetupRow sx={{ opacity: incomplete ? 0.7 : 1 }}>
      <Box>
        <SideMark direction={setup.direction}>{setup.direction}</SideMark>
        {incomplete ? (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', fontFamily: '"IBM Plex Mono", monospace', mt: 0.25 }}
          >
            incomplete
          </Typography>
        ) : null}
        {stopBreached ? (
          <Typography
            variant="caption"
            color="error"
            sx={{ display: 'block', fontFamily: '"IBM Plex Mono", monospace', mt: 0.25 }}
          >
            stop passed
          </Typography>
        ) : null}
      </Box>

      <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
        <Mono sx={{ display: { xs: 'none', md: 'block' } }}>
          {formatPx(setup.entryLow)}–{formatPx(setup.entryHigh)}
        </Mono>
        {related.own.length > 0 ? (
          <Mono sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'primary.main' }}>
            {describeTrades(related.own)}
          </Mono>
        ) : null}
        {related.similar.length > 0 ? (
          <Mono sx={{ fontSize: '0.75rem', color: 'warning.dark' }}>similar trade open</Mono>
        ) : null}
        <Box sx={{ display: { xs: 'block', md: 'none' } }}>
          <SetupLadder setup={setup} />
          {profit.ok ? (
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
              Profit {formatProfitPctRange(profit.range.profitPctLow, profit.range.profitPctHigh)}
            </Typography>
          ) : null}
        </Box>
      </Box>

      <Box sx={{ display: { xs: 'none', md: 'block' } }}>
        <Mono>{setup.stop != null ? formatPx(setup.stop) : '—'}</Mono>
      </Box>

      <Box sx={{ display: { xs: 'none', md: 'block' } }}>
        <Mono>
          {(setup.targets ?? []).length > 0 ? (setup.targets ?? []).map(formatPx).join(' · ') : '—'}
        </Mono>
      </Box>

      <Box sx={{ display: { xs: 'none', md: 'block' } }}>
        {setup.position === 'unknown' ? (
          <DistanceMark>—</DistanceMark>
        ) : (
          <>
            <DistanceMark emphasis={inZone}>{setup.position}</DistanceMark>
            {setup.position !== 'inside' ? (
              <Mono sx={{ display: 'block', color: 'text.secondary', fontSize: '0.75rem' }}>
                {formatPct(setup.distancePct)}
              </Mono>
            ) : null}
          </>
        )}
      </Box>

      <Box sx={{ display: { xs: 'none', md: 'block' } }}>
        {profit.ok ? (
          <>
            <Mono sx={{ color: 'success.main', fontWeight: 600 }}>
              {formatProfitPctRange(profit.range.profitPctLow, profit.range.profitPctHigh)}
            </Mono>
            <Mono sx={{ display: 'block', color: 'text.secondary', fontSize: '0.75rem' }}>
              {formatRewardRiskRange(profit.range.rewardRiskLow, profit.range.rewardRiskHigh)}
            </Mono>
          </>
        ) : (
          <Mono sx={{ color: 'text.secondary' }}>—</Mono>
        )}
      </Box>

      <RowActions
        sx={{
          width: '100%',
          gridColumn: { xs: 2, md: 'auto' },
          gridRow: { xs: 1, md: 'auto' },
        }}
      >
        <OpenTradeButton
          type="button"
          disabled={!canOpen}
          title={canOpen ? 'Preview spot order plan' : 'Spot short not supported yet'}
          onClick={() => onOpenTrade(setup)}
        >
          Open trade
        </OpenTradeButton>
        <SetupMeta setup={setup} />
      </RowActions>
    </SetupRow>
  )
}

export type SetupsDeskProps = {
  signedIn: boolean
  setups: TradeSetupDocument[]
  spots: Record<string, SpotPriceResult>
  exchanges: ExchangeDocument[]
  /** Active Paper trades of the user, across all setups. */
  trades: SetupTrade[]
  tradesUnavailable: boolean
  /** Undefined lists both directions. */
  side: SetupDirection | undefined
  onSideChange: (side: SetupDirection | undefined) => void
  showIncomplete: boolean
  hideTraded: boolean
  loading: boolean
  error: string | null
  onShowIncompleteChange: (show: boolean) => void
  onHideTradedChange: (hide: boolean) => void
  onLoginClick: () => void
  onAddExchangeClick: () => void
  onPlaceSpotOrderPlan: (
    input: Omit<SubmitSpotOrderPlanInput, 'userId'>,
  ) => Promise<SubmitSpotOrderPlanResult>
  isPlacingSpotOrderPlan: boolean
}

export const SetupsDesk: React.FunctionComponent<SetupsDeskProps> = ({
  signedIn,
  setups,
  spots,
  exchanges,
  trades,
  tradesUnavailable,
  side,
  onSideChange,
  showIncomplete,
  hideTraded,
  loading,
  error,
  onShowIncompleteChange,
  onHideTradedChange,
  onLoginClick,
  onAddExchangeClick,
  onPlaceSpotOrderPlan,
  isPlacingSpotOrderPlan,
}) => {
  const [tradeSetup, setTradeSetup] = useState<RankedSetup | null>(null)

  if (!signedIn) {
    return (
      <Alert severity="info">
        Sign in to view trade setups.{' '}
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

  if (loading) {
    return <Typography color="text.secondary">Loading setups…</Typography>
  }

  if (error !== null) {
    return <Alert severity="error">{error}</Alert>
  }

  const sideSetups = side === undefined ? setups : setups.filter((row) => row.direction === side)
  const incompleteCount = sideSetups.filter((row) => row.completeness === 'incomplete').length
  const matchingSetups = showIncomplete
    ? sideSetups
    : sideSetups.filter((row) => row.completeness === 'complete')
  const tradedCount = matchingSetups.filter((row) => hasRelatedTrade(row, trades)).length
  const visibleSetups = hideTraded
    ? matchingSetups.filter((row) => !hasRelatedTrade(row, trades))
    : matchingSetups
  const groups = groupByAsset(rankSetupsForDesk(visibleSetups, spots))

  return (
    <Desk>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        <Box>
          <DeskTitle>Setups</DeskTitle>
          <DeskLead>
            {visibleSetups.length > 0
              ? 'Active entries by asset. Open trade builds a spot preview (ladder, stop, take-profits).'
              : setups.length > 0
                ? 'All active setups are hidden. Use the filters to show them.'
                : 'No active or triggered setups. When Grok saves from Telegram, they show up here.'}
          </DeskLead>
        </Box>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 2.5,
            rowGap: 1,
          }}
        >
          <SegmentRow role="group" aria-label="Direction">
            {SIDE_OPTIONS.map((option) => (
              <SegmentButton
                key={option.label}
                type="button"
                active={side === option.value}
                aria-pressed={side === option.value}
                onClick={() => onSideChange(option.value)}
              >
                {option.label}
              </SegmentButton>
            ))}
          </SegmentRow>
          {tradedCount > 0 || hideTraded ? (
            <FilterButton type="button" onClick={() => onHideTradedChange(!hideTraded)}>
              {hideTraded ? 'Show' : 'Hide'} setups with an open or similar trade ({tradedCount})
            </FilterButton>
          ) : null}
          {incompleteCount > 0 ? (
            <FilterButton type="button" onClick={() => onShowIncompleteChange(!showIncomplete)}>
              {showIncomplete ? 'Hide' : 'Show'} incomplete setups ({incompleteCount})
            </FilterButton>
          ) : null}
        </Box>
      </Box>

      {tradesUnavailable ? (
        <Alert severity="warning">
          Your Paper trades could not be loaded, so existing trades may not be marked here.
        </Alert>
      ) : null}

      {groups.length > 0 ? (
        <DeskTable>
          <DeskColHeader aria-hidden>
            <ColLabel>Side</ColLabel>
            <ColLabel>Entry</ColLabel>
            <ColLabel>Stop</ColLabel>
            <ColLabel>Targets</ColLabel>
            <ColLabel>Vs zone</ColLabel>
            <ColLabel>Profit</ColLabel>
            <ColLabel sx={{ textAlign: 'right' }}>Actions</ColLabel>
          </DeskColHeader>

          {groups.map((group) => (
            <AssetBlock key={group.asset}>
              <AssetHeader>
                <AssetName>{group.asset}</AssetName>
                <SpotReadout>
                  {group.spot !== null ? `spot ${formatPx(group.spot)}` : 'spot —'}
                  <Box component="span" sx={{ color: 'text.disabled', mx: 0.75 }}>
                    /
                  </Box>
                  {group.rows.length} {group.rows.length === 1 ? 'setup' : 'setups'}
                </SpotReadout>
              </AssetHeader>
              {group.rows.map((row) => (
                <SetupLine key={row.id} setup={row} trades={trades} onOpenTrade={setTradeSetup} />
              ))}
            </AssetBlock>
          ))}
        </DeskTable>
      ) : null}

      <OpenTradeDialog
        open={tradeSetup !== null}
        setup={tradeSetup}
        spot={tradeSetup !== null ? (spots[tradeSetup.asset]?.spot.price ?? null) : null}
        exchanges={exchanges}
        trades={trades}
        onClose={() => setTradeSetup(null)}
        onAddExchangeClick={() => {
          setTradeSetup(null)
          onAddExchangeClick()
        }}
        onPlaceSpotOrderPlan={onPlaceSpotOrderPlan}
        isPlacingSpotOrderPlan={isPlacingSpotOrderPlan}
      />
    </Desk>
  )
}
