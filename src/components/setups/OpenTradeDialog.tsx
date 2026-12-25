import type * as React from 'react'
import { useMemo, useState } from 'react'
import {
  Alert,
  Button,
  DialogActions,
  DialogContent,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  TextField,
} from '@mui/material'

import { buildSpotOrderPlan, type SpotOrderPlanOk } from '../../data/buildSpotOrderPlan'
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
import { isStopBreached } from '../../data/isStopBreached'
import { describeTrades, findRelatedTrades, type SetupTrade } from '../../data/setupTrades'
import type { TradeSetupDocument } from '../../data/tradeSetupSchemas'
import { buildOpenTradePreviewModel } from './planPreviewModel'
import {
  CompatBadge,
  Controls,
  DialogAsset,
  DialogBody,
  DialogHead,
  FootNote,
  LevelHint,
  LevelPx,
  LevelRow,
  LevelSz,
  MetricLabel,
  MetricList,
  MetricRow,
  MetricValue,
  MetricValueStack,
  MetricsCaption,
  PlanSection,
  PlanStack,
  PreviewBadge,
  ProfitMeta,
  SectionHead,
  SectionMeta,
  SectionTitle,
  StrategyBanner,
  StrategyBannerBody,
  StrategyBannerTitle,
  TradeDialog,
} from './openTradeDialog.styles'

function formatPx(n: number): string {
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (n >= 1) return n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
  return n.toPrecision(4)
}

function formatSz(n: number): string {
  if (n >= 1) return n.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')
  return n.toPrecision(6)
}

function formatQuote(n: number, ccy: string): string {
  const abs = Math.abs(n)
  const body = abs >= 100 ? abs.toFixed(0) : abs >= 1 ? abs.toFixed(2) : abs.toPrecision(3)
  const sign = n < 0 ? '−' : n > 0 ? '+' : ''
  return `${sign}${body} ${ccy}`
}

function setupTargetPrices(setup: TradeSetupDocument): number[] {
  return [...(setup.targets ?? [])]
    .filter((value): value is number => value !== null && Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b)
}

function pickTargets(targets: number[], count: number): number[] {
  if (count <= 0 || targets.length === 0) return []
  if (count >= targets.length) return targets
  return targets.slice(0, count)
}

type PlanBodyProps = {
  plan: SpotOrderPlanOk
  asset: string
  venue: 'okx' | 'paper'
}

const PlanBody: React.FunctionComponent<PlanBodyProps> = ({ plan, asset, venue }) => {
  const preview = buildOpenTradePreviewModel({ venue, plan })
  const buysHighToLow = [...plan.entries].sort((a, b) => b.px - a.px)
  const sellsLowToHigh = [...plan.takeProfits].sort((a, b) => a.px - b.px)
  const avgEntry = plan.quoteAmount / plan.totalBase
  const profit = estimateTradeProfit({
    direction: 'long',
    entryLow: plan.entryLow,
    entryHigh: plan.entryHigh,
    avgEntry,
    stopPx: plan.stop.triggerPx,
    targets: plan.takeProfits.map((tp) => tp.px),
    quoteAmount: plan.quoteAmount,
  })

  const tpCompatByPx = new Map(
    preview.exitLegs
      .filter((l) => l.kind === 'exit_take_profit_limit' && l.px !== undefined)
      .map((l) => [l.px as number, l] as const),
  )
  const stopLeg = preview.exitLegs.find((l) => l.kind === 'exit_stop_market')

  return (
    <>
      {preview.showStrategyBanner && preview.strategyCompatibility !== null ? (
        <StrategyBanner>
          <StrategyBannerTitle>
            Execution compatibility · {preview.strategyCompatibility}
            {preview.executionReady ? '' : ' · not fully executable'}
          </StrategyBannerTitle>
          {preview.strategyNotes.map((note) => (
            <StrategyBannerBody key={note}>{note}</StrategyBannerBody>
          ))}
        </StrategyBanner>
      ) : null}

      {preview.showResidualWarning ? (
        <Alert severity="warning">
          Residual base after lot rounding: {formatSz(preview.residualBase)} {asset}. Not allocated
          to take-profit legs.
        </Alert>
      ) : null}

      {preview.warnings.includes('below_min_sz') ? (
        <Alert severity="warning">One or more sizes fall below the instrument minimum size.</Alert>
      ) : null}

      {profit.ok ? (
        <>
          {preview.metricsLabel !== null ? (
            <MetricsCaption>{preview.metricsLabel}</MetricsCaption>
          ) : null}
          <MetricList>
            <MetricRow>
              <MetricLabel>Profit</MetricLabel>
              <MetricValueStack>
                <MetricValue tone={preview.metricsTone === 'neutral' ? 'neutral' : 'profit'}>
                  {formatProfitPctRange(profit.range.profitPctLow, profit.range.profitPctHigh)}
                </MetricValue>
                {profit.range.profitQuoteLow !== null && profit.range.profitQuoteHigh !== null ? (
                  <MetricValue>
                    {formatQuote(profit.range.profitQuoteLow, plan.quoteCurrency)}
                    {' to '}
                    {formatQuote(profit.range.profitQuoteHigh, plan.quoteCurrency)}
                  </MetricValue>
                ) : null}
              </MetricValueStack>
            </MetricRow>
            <MetricRow>
              <MetricLabel>Reward / risk</MetricLabel>
              <MetricValue>
                {formatRewardRiskRange(profit.range.rewardRiskLow, profit.range.rewardRiskHigh)}
              </MetricValue>
            </MetricRow>
            {profit.range.lossQuoteAtStop !== null ? (
              <MetricRow>
                <MetricLabel>Risk at stop</MetricLabel>
                <MetricValue tone={preview.metricsTone === 'neutral' ? 'neutral' : 'risk'}>
                  {formatQuote(-profit.range.lossQuoteAtStop, plan.quoteCurrency)}
                </MetricValue>
              </MetricRow>
            ) : null}
          </MetricList>
        </>
      ) : (
        <ProfitMeta>
          No take-profit levels — add targets on the setup, or set Sells above 0.
        </ProfitMeta>
      )}

      <PlanStack>
        <PlanSection>
          <SectionHead>
            <SectionTitle>Buys</SectionTitle>
            <SectionMeta>
              {plan.ladderCount} · {formatPx(plan.entryLow)}–{formatPx(plan.entryHigh)}
            </SectionMeta>
          </SectionHead>
          {buysHighToLow.map((entry, index) => {
            const entryLeg = preview.entryLegs.find((l) => l.px === entry.px)
            return (
              <LevelRow key={`buy-${index}`}>
                <LevelPx tone="buy">{formatPx(entry.px)}</LevelPx>
                <LevelSz>{formatSz(entry.sz)}</LevelSz>
                <LevelHint>
                  {formatPx(entry.quote)} {plan.quoteCurrency}
                  {entryLeg !== undefined ? (
                    <>
                      {' · '}
                      <CompatBadge state={entryLeg.compatibility}>
                        {entryLeg.compatibility}
                      </CompatBadge>
                    </>
                  ) : null}
                </LevelHint>
              </LevelRow>
            )
          })}
        </PlanSection>

        <PlanSection>
          <SectionHead>
            <SectionTitle>Sells</SectionTitle>
            <SectionMeta>
              {sellsLowToHigh.length > 0 ? `${sellsLowToHigh.length} · limit · even size` : 'none'}
            </SectionMeta>
          </SectionHead>
          {sellsLowToHigh.length === 0 ? (
            <LevelRow>
              <LevelPx>—</LevelPx>
              <LevelSz>—</LevelSz>
              <LevelHint>no targets</LevelHint>
            </LevelRow>
          ) : (
            sellsLowToHigh.map((tp, index) => {
              const annotated = tpCompatByPx.get(tp.px)
              return (
                <LevelRow key={`tp-${index}`}>
                  <LevelPx tone="tp">{formatPx(tp.px)}</LevelPx>
                  <LevelSz>{formatSz(annotated?.sz ?? tp.sz)}</LevelSz>
                  <LevelHint>
                    {venue === 'okx' ? preview.exitActivationLabel : 'take profit'}
                    {annotated !== undefined ? (
                      <>
                        {' · '}
                        <CompatBadge state={annotated.compatibility}>
                          {annotated.compatibility}
                        </CompatBadge>
                      </>
                    ) : null}
                  </LevelHint>
                </LevelRow>
              )
            })
          )}
        </PlanSection>

        <PlanSection>
          <SectionHead>
            <SectionTitle>Stop</SectionTitle>
            <SectionMeta>
              {plan.stop.rule === 'from_setup' ? 'from setup' : 'floor −1%'}
            </SectionMeta>
          </SectionHead>
          <LevelRow>
            <LevelPx tone="stop">{formatPx(plan.stop.triggerPx)}</LevelPx>
            <LevelSz>{formatSz(stopLeg?.sz ?? plan.stop.sz)}</LevelSz>
            <LevelHint>
              {venue === 'okx' ? preview.exitActivationLabel : 'stop-market'}
              {stopLeg !== undefined ? (
                <>
                  {' · '}
                  <CompatBadge state={stopLeg.compatibility}>{stopLeg.compatibility}</CompatBadge>
                </>
              ) : null}
            </LevelHint>
          </LevelRow>
        </PlanSection>

        <FootNote>
          {plan.instrumentHint} · ≈ {formatSz(plan.totalBase)} {asset}
          {plan.warnings.includes('stop_nudged_off_floor')
            ? ' · stop nudged 1% under entry floor'
            : null}
          {plan.warnings.includes('missing_stop') ? ' · no setup stop, using floor −1%' : null}
          {venue === 'okx'
            ? ' · OKX preview only — documented acceptance does not guarantee fill'
            : null}
        </FootNote>
      </PlanStack>
    </>
  )
}

type OpenTradeFormProps = {
  setup: TradeSetupDocument
  /** Latest spot price, or null when unknown. */
  spot: number | null
  exchanges: ExchangeDocument[]
  /** Active Paper trades of the user, across all setups. */
  trades: SetupTrade[]
  onClose: () => void
  onAddExchangeClick: () => void
  onPlaceSpotOrderPlan: (
    input: Omit<SubmitSpotOrderPlanInput, 'userId'>,
  ) => Promise<SubmitSpotOrderPlanResult>
  isPlacingSpotOrderPlan: boolean
}

const OpenTradeForm: React.FunctionComponent<OpenTradeFormProps> = ({
  setup,
  spot,
  exchanges,
  trades,
  onClose,
  onAddExchangeClick,
  onPlaceSpotOrderPlan,
  isPlacingSpotOrderPlan,
}) => {
  const availableTargets = useMemo(() => setupTargetPrices(setup), [setup])
  const [exchangeId, setExchangeId] = useState('')
  const [amountText, setAmountText] = useState('100')
  const [ladderCount, setLadderCount] = useState(3)
  const [sellCount, setSellCount] = useState(() => Math.min(availableTargets.length, 20))
  const [placeError, setPlaceError] = useState<string | null>(null)

  const selected = exchanges.find((row) => row.id === exchangeId) ?? exchanges[0] ?? null
  const quoteAmount = Number(amountText)
  const targetPrices = useMemo(
    () => pickTargets(availableTargets, sellCount),
    [availableTargets, sellCount],
  )

  const plan = useMemo(() => {
    if (selected === null) return null
    return buildSpotOrderPlan({
      setup,
      quoteAmount: Number.isFinite(quoteAmount) ? quoteAmount : 0,
      ladderCount,
      quoteCurrency: selected.quoteCurrency,
      targetsOverride: targetPrices,
    })
  }, [setup, selected, quoteAmount, ladderCount, targetPrices])

  const canPlaceOnPaper =
    selected !== null &&
    selected.venue === 'paper' &&
    plan !== null &&
    plan.ok &&
    setup.direction === 'long'

  const handlePlace = async () => {
    if (selected === null || plan === null || !plan.ok) return
    setPlaceError(null)
    try {
      const result = await onPlaceSpotOrderPlan({
        exchange: selected,
        setup: {
          id: setup.id,
          revision: setup.revision,
          asset: setup.asset,
          direction: setup.direction,
        },
        plan,
      })
      if (result.status === 'accepted') {
        onClose()
        return
      }
      if (result.status === 'unsupported') {
        setPlaceError('This exchange is preview-only. Choose Paper to place.')
      }
    } catch (error) {
      setPlaceError(error instanceof Error ? error.message : 'Place failed')
    }
  }

  const related = findRelatedTrades(setup, trades)
  const maxSells = Math.max(availableTargets.length, 0)

  return (
    <>
      <DialogContent sx={{ p: 0 }}>
        <DialogBody>
          <DialogHead>
            <DialogAsset>
              {setup.asset} · {setup.direction}
            </DialogAsset>
            <PreviewBadge>{selected?.venue === 'paper' ? 'Paper' : 'Preview'}</PreviewBadge>
          </DialogHead>

          {exchanges.length === 0 ? (
            <Alert severity="warning">
              Add an exchange first.{' '}
              <Button type="button" size="small" onClick={onAddExchangeClick}>
                Add exchange
              </Button>
            </Alert>
          ) : (
            <Controls>
              <FormControl fullWidth size="small">
                <InputLabel id="open-trade-exchange-label">Exchange</InputLabel>
                <Select
                  labelId="open-trade-exchange-label"
                  label="Exchange"
                  value={selected?.id ?? ''}
                  onChange={(event) => setExchangeId(event.target.value)}
                >
                  {exchanges.map((row) => (
                    <MenuItem key={row.id} value={row.id}>
                      {row.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                label={`Amount (${selected?.quoteCurrency ?? 'USDT'})`}
                size="small"
                value={amountText}
                onChange={(event) => setAmountText(event.target.value)}
                slotProps={{ htmlInput: { inputMode: 'decimal' } }}
              />
              <TextField
                label="Buys"
                size="small"
                type="number"
                value={ladderCount}
                onChange={(event) => setLadderCount(Number(event.target.value))}
                slotProps={{ htmlInput: { min: 1, max: 20 } }}
              />
              <TextField
                label="Sells"
                size="small"
                type="number"
                value={sellCount}
                disabled={maxSells === 0}
                onChange={(event) => {
                  const next = Number(event.target.value)
                  if (!Number.isFinite(next)) return
                  const cap = maxSells === 0 ? 0 : maxSells
                  setSellCount(Math.max(0, Math.min(cap, Math.floor(next))))
                }}
                slotProps={{ htmlInput: { min: 0, max: Math.max(maxSells, 0) } }}
              />
            </Controls>
          )}

          {setup.direction === 'short' ? (
            <Alert severity="warning">Spot short is not supported yet.</Alert>
          ) : null}

          {related.own.length > 0 ? (
            <Alert severity="warning">
              You already have a Paper trade for this setup: {describeTrades(related.own)}.
            </Alert>
          ) : null}

          {related.similar.length > 0 ? (
            <Alert severity="warning">
              Another setup already has a {setup.asset} trade in an overlapping entry zone:{' '}
              {related.similar
                .map(
                  (trade) =>
                    `${formatPx(trade.entryLow)}–${formatPx(trade.entryHigh)} (${describeTrades([trade])})`,
                )
                .join(', ')}
              .
            </Alert>
          ) : null}

          {spot === null ? (
            <Alert severity="info">
              Current price unavailable. Check yourself whether the stop has already been passed.
            </Alert>
          ) : null}

          {spot !== null && isStopBreached({ ...setup, spot }) ? (
            <Alert severity="warning">
              Price ({formatPx(spot)}) has already passed the stop. A new entry would likely be
              stopped out at a loss right away.
            </Alert>
          ) : null}

          {plan !== null && !plan.ok ? (
            <Alert severity="error">{plan.error.replaceAll('_', ' ')}</Alert>
          ) : null}

          {placeError !== null ? <Alert severity="error">{placeError}</Alert> : null}

          {plan !== null && plan.ok && selected !== null ? (
            <PlanBody
              plan={plan}
              asset={setup.asset}
              venue={selected.venue === 'paper' ? 'paper' : 'okx'}
            />
          ) : null}
        </DialogBody>
      </DialogContent>

      <DialogActions sx={{ px: 2.5, py: 1.5, borderTop: 1, borderColor: 'divider' }}>
        <Button type="button" onClick={onClose} disabled={isPlacingSpotOrderPlan}>
          Close
        </Button>
        <Button
          type="button"
          variant="contained"
          disabled={!canPlaceOnPaper || isPlacingSpotOrderPlan}
          onClick={() => {
            void handlePlace()
          }}
        >
          {isPlacingSpotOrderPlan
            ? 'Placing…'
            : selected?.venue === 'paper'
              ? 'Place on Paper'
              : 'Place on exchange (soon)'}
        </Button>
      </DialogActions>
    </>
  )
}

export type OpenTradeDialogProps = {
  open: boolean
  setup: TradeSetupDocument | null
  /** Latest spot price, or null when unknown. */
  spot: number | null
  exchanges: ExchangeDocument[]
  /** Active Paper trades of the user, across all setups. */
  trades: SetupTrade[]
  onClose: () => void
  onAddExchangeClick: () => void
  onPlaceSpotOrderPlan: (
    input: Omit<SubmitSpotOrderPlanInput, 'userId'>,
  ) => Promise<SubmitSpotOrderPlanResult>
  isPlacingSpotOrderPlan: boolean
}

export const OpenTradeDialog: React.FunctionComponent<OpenTradeDialogProps> = ({
  open,
  setup,
  spot,
  exchanges,
  trades,
  onClose,
  onAddExchangeClick,
  onPlaceSpotOrderPlan,
  isPlacingSpotOrderPlan,
}) => {
  return (
    <TradeDialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      {setup !== null ? (
        <OpenTradeForm
          key={`${setup.id}:${setup.revision}`}
          setup={setup}
          spot={spot}
          exchanges={exchanges}
          trades={trades}
          onClose={onClose}
          onAddExchangeClick={onAddExchangeClick}
          onPlaceSpotOrderPlan={onPlaceSpotOrderPlan}
          isPlacingSpotOrderPlan={isPlacingSpotOrderPlan}
        />
      ) : null}
    </TradeDialog>
  )
}
