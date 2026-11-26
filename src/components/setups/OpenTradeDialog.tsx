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
import type { TradeSetupDocument } from '../../data/tradeSetupSchemas'
import {
  Controls,
  DialogAsset,
  DialogHead,
  FootNote,
  GhostAction,
  LevelHint,
  LevelPx,
  LevelRow,
  LevelSz,
  PlanSection,
  PlanStack,
  PreviewBadge,
  ProfitBig,
  ProfitHero,
  ProfitLabel,
  ProfitSub,
  SectionHead,
  SectionMeta,
  SectionTitle,
  TpEditRow,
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

function parseTpTexts(texts: string[]): number[] {
  return texts
    .map((text) => Number(text.trim()))
    .filter((value) => Number.isFinite(value) && value > 0)
}

function seedTpTexts(setup: TradeSetupDocument): string[] {
  const fromSetup = (setup.targets ?? [])
    .filter((value): value is number => value !== null && Number.isFinite(value))
    .map((value) => String(value))
  return fromSetup.length > 0 ? fromSetup : ['']
}

type PlanBodyProps = {
  plan: SpotOrderPlanOk
  asset: string
  tpTexts: string[]
  onTpTextChange: (index: number, value: string) => void
  onRemoveTp: (index: number) => void
  onAddTp: () => void
}

const PlanBody: React.FunctionComponent<PlanBodyProps> = ({
  plan,
  asset,
  tpTexts,
  onTpTextChange,
  onRemoveTp,
  onAddTp,
}) => {
  const buysHighToLow = [...plan.entries].sort((a, b) => b.px - a.px)
  const vwap = plan.quoteAmount / plan.totalBase
  const profit = estimateTradeProfit({
    direction: 'long',
    entryLow: plan.entryLow,
    entryHigh: plan.entryHigh,
    avgEntry: vwap,
    stopPx: plan.stop.triggerPx,
    targets: plan.takeProfits.map((tp) => tp.px),
    quoteAmount: plan.quoteAmount,
  })
  const validTpCount = parseTpTexts(tpTexts).length
  const szEach = validTpCount > 0 ? plan.totalBase / validTpCount : 0

  return (
    <>
      {profit.ok ? (
        <ProfitHero>
          <ProfitLabel>Profit if full exit at TP</ProfitLabel>
          <ProfitBig>
            {formatProfitPctRange(profit.range.profitPctLow, profit.range.profitPctHigh)}
          </ProfitBig>
          <ProfitSub>
            {formatRewardRiskRange(profit.range.rewardRiskLow, profit.range.rewardRiskHigh)}
            {' · '}
            fill ≈ {formatPx(vwap)}
            {profit.range.profitQuoteLow !== null &&
            profit.range.profitQuoteHigh !== null &&
            profit.range.lossQuoteAtStop !== null ? (
              <>
                <br />
                {formatQuote(profit.range.profitQuoteLow, plan.quoteCurrency)}
                {' … '}
                {formatQuote(profit.range.profitQuoteHigh, plan.quoteCurrency)}
                {' · risk '}
                {formatQuote(-profit.range.lossQuoteAtStop, plan.quoteCurrency)}
              </>
            ) : null}
          </ProfitSub>
        </ProfitHero>
      ) : (
        <ProfitHero>
          <ProfitLabel>Profit</ProfitLabel>
          <ProfitBig sx={{ color: 'text.secondary', fontSize: '1.25rem' }}>
            Add take-profit prices
          </ProfitBig>
        </ProfitHero>
      )}

      <PlanStack>
        {plan.warnings.includes('stop_nudged_off_floor') ? (
          <Alert severity="info" sx={{ py: 0.5 }}>
            Setup stop sat on the entry floor — moved to 1% under so it clears the lowest buy.
          </Alert>
        ) : null}
        {plan.warnings.includes('missing_stop') ? (
          <Alert severity="warning" sx={{ py: 0.5 }}>
            No setup stop — using 1% under the entry floor.
          </Alert>
        ) : null}

        <PlanSection>
          <SectionHead>
            <SectionTitle>Take profit</SectionTitle>
            <GhostAction type="button" onClick={onAddTp}>
              + add
            </GhostAction>
          </SectionHead>
          <SectionMeta sx={{ mb: 0.5 }}>Limit sells · size split evenly</SectionMeta>
          {tpTexts.map((text, index) => (
            <TpEditRow key={`tp-edit-${index}`}>
              <TextField
                size="small"
                label={index === 0 ? 'Price' : undefined}
                placeholder="TP price"
                value={text}
                onChange={(event) => onTpTextChange(index, event.target.value)}
                slotProps={{ htmlInput: { inputMode: 'decimal' } }}
                fullWidth
              />
              <LevelSz sx={{ minWidth: '4.5rem' }}>
                {Number(text) > 0 && Number.isFinite(Number(text)) ? formatSz(szEach) : '—'}
              </LevelSz>
              <GhostAction
                type="button"
                aria-label={`Remove take profit ${index + 1}`}
                onClick={() => onRemoveTp(index)}
              >
                remove
              </GhostAction>
            </TpEditRow>
          ))}
        </PlanSection>

        <PlanSection>
          <SectionHead>
            <SectionTitle>Buys</SectionTitle>
            <SectionMeta>
              {plan.ladderCount} · {formatPx(plan.entryLow)}–{formatPx(plan.entryHigh)}
            </SectionMeta>
          </SectionHead>
          {buysHighToLow.map((entry, index) => (
            <LevelRow key={`buy-${index}`}>
              <LevelPx tone="buy">{formatPx(entry.px)}</LevelPx>
              <LevelSz>{formatSz(entry.sz)}</LevelSz>
              <LevelHint>
                {formatPx(entry.quote)} {plan.quoteCurrency}
              </LevelHint>
            </LevelRow>
          ))}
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
            <LevelSz>{formatSz(plan.stop.sz)}</LevelSz>
            <LevelHint>stop-market</LevelHint>
          </LevelRow>
        </PlanSection>

        <FootNote>
          {plan.instrumentHint} · ≈ {formatSz(plan.totalBase)} {asset}
        </FootNote>
      </PlanStack>
    </>
  )
}

type OpenTradeFormProps = {
  setup: TradeSetupDocument
  exchanges: ExchangeDocument[]
  onClose: () => void
  onAddExchangeClick: () => void
  onPlaceSpotOrderPlan: (
    input: Omit<SubmitSpotOrderPlanInput, 'userId'>,
  ) => Promise<SubmitSpotOrderPlanResult>
  isPlacingSpotOrderPlan: boolean
}

const OpenTradeForm: React.FunctionComponent<OpenTradeFormProps> = ({
  setup,
  exchanges,
  onClose,
  onAddExchangeClick,
  onPlaceSpotOrderPlan,
  isPlacingSpotOrderPlan,
}) => {
  const [exchangeId, setExchangeId] = useState('')
  const [amountText, setAmountText] = useState('100')
  const [ladderCount, setLadderCount] = useState(3)
  const [tpTexts, setTpTexts] = useState(() => seedTpTexts(setup))
  const [placeError, setPlaceError] = useState<string | null>(null)

  const selected = exchanges.find((row) => row.id === exchangeId) ?? exchanges[0] ?? null
  const quoteAmount = Number(amountText)
  const targetPrices = useMemo(() => parseTpTexts(tpTexts), [tpTexts])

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

  return (
    <>
      <DialogHead>
        <DialogAsset>Open trade · {setup.asset}</DialogAsset>
        <PreviewBadge>{selected?.venue === 'paper' ? 'Paper' : 'Preview'}</PreviewBadge>
      </DialogHead>

      <DialogContent sx={{ px: 0, pt: 0, pb: 0 }}>
        {exchanges.length === 0 ? (
          <Alert severity="warning" sx={{ mx: 3, mb: 2 }}>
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
              helperText="Ladder"
            />
          </Controls>
        )}

        {setup.direction === 'short' ? (
          <Alert severity="warning" sx={{ mx: 3, mt: 2 }}>
            Spot short is not supported in preview.
          </Alert>
        ) : null}

        {plan !== null && !plan.ok ? (
          <Alert severity="error" sx={{ mx: 3, mt: 2 }}>
            {plan.error.replaceAll('_', ' ')}
          </Alert>
        ) : null}

        {placeError !== null ? (
          <Alert severity="error" sx={{ mx: 3, mt: 2 }}>
            {placeError}
          </Alert>
        ) : null}

        {plan !== null && plan.ok ? (
          <PlanBody
            plan={plan}
            asset={setup.asset}
            tpTexts={tpTexts}
            onTpTextChange={(index, value) => {
              setTpTexts((prev) => prev.map((row, i) => (i === index ? value : row)))
            }}
            onRemoveTp={(index) => {
              setTpTexts((prev) => {
                const next = prev.filter((_, i) => i !== index)
                return next.length === 0 ? [''] : next
              })
            }}
            onAddTp={() => {
              setTpTexts((prev) => [...prev, ''])
            }}
          />
        ) : null}
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, borderTop: 1, borderColor: 'divider' }}>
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
  exchanges: ExchangeDocument[]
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
  exchanges,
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
          exchanges={exchanges}
          onClose={onClose}
          onAddExchangeClick={onAddExchangeClick}
          onPlaceSpotOrderPlan={onPlaceSpotOrderPlan}
          isPlacingSpotOrderPlan={isPlacingSpotOrderPlan}
        />
      ) : null}
    </TradeDialog>
  )
}
