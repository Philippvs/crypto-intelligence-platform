import type { AnalysisRepository } from '../analyses/repository'
import { candleLimitFor, isChartInterval, isChartRange } from './chartParams'
import type { MarketClient } from './client'
import type { MarketSnapshotRepository } from './repository'
import { biasFromCloses, describeStructure } from './trend'
import { comparePriceToZones, normalizePriceZones, summarizeZoneComparisons } from './zoneCompare'
import type {
  ChartInterval,
  ChartRange,
  MarketZoneComparisonResult,
  SpotPrice,
  SpotQuote,
  TimeframeTrend,
} from './types'

export type MarketService = {
  getSpotPrice: (input: {
    asset: string
    quote?: SpotQuote
    persist?: boolean
  }) => Promise<{ spot: SpotPrice; snapshotId: string | null }>
  compareZonesToMarket: (input: {
    asset: string
    analysisId?: string
    quote?: SpotQuote
    persist?: boolean
    interval?: string
    range?: string
  }) => Promise<MarketZoneComparisonResult>
}

const TREND_TIMEFRAMES: ChartInterval[] = ['4h', '1d', '1w', '1M']

export function createMarketService(deps: {
  client: MarketClient
  snapshots: MarketSnapshotRepository
  analyses: AnalysisRepository
}): MarketService {
  const getSpotPrice: MarketService['getSpotPrice'] = async ({
    asset,
    quote = 'USDT',
    persist = false,
  }) => {
    const spot = await deps.client.getSpotPrice({ asset, quote })
    if (!persist) return { spot, snapshotId: null }
    const snapshot = await deps.snapshots.create(spot)
    return { spot, snapshotId: snapshot.id }
  }

  return {
    getSpotPrice,

    async compareZonesToMarket({
      asset,
      analysisId,
      quote = 'USDT',
      persist = false,
      interval: intervalRaw,
      range: rangeRaw,
    }) {
      const normalizedAsset = asset.trim().toUpperCase()
      const interval: ChartInterval =
        intervalRaw !== undefined && isChartInterval(intervalRaw) ? intervalRaw : '1d'
      const range: ChartRange = rangeRaw !== undefined && isChartRange(rangeRaw) ? rangeRaw : '6M'
      let analysisIdUsed: string | null = analysisId ?? null
      let rawZones: unknown = []

      if (analysisId !== undefined && analysisId.length > 0) {
        const analysis = await deps.analyses.getById(analysisId)
        if (analysis === null) {
          throw new Error(`Analysis not found: ${analysisId}`)
        }
        if (analysis.asset !== normalizedAsset) {
          throw new Error(`Analysis ${analysisId} is for ${analysis.asset}, not ${normalizedAsset}`)
        }
        rawZones = analysis.priceZones
        analysisIdUsed = analysis.id
      } else {
        const latest = await deps.analyses.listByAsset(normalizedAsset, 1)
        if (latest.length === 0) {
          throw new Error(`No analyses found for ${normalizedAsset}`)
        }
        rawZones = latest[0]?.priceZones ?? []
        analysisIdUsed = latest[0]?.id ?? null
      }

      const zones = normalizePriceZones(rawZones)
      if (zones.length === 0) {
        throw new Error('Analysis has no usable price zones')
      }

      const chartLimit = candleLimitFor(interval, range)

      const [{ spot }, ticker24h, candles, ...trendSeries] = await Promise.all([
        getSpotPrice({ asset: normalizedAsset, quote, persist }),
        deps.client.get24hTicker({ asset: normalizedAsset, quote }).catch(() => null),
        deps.client.getKlines({
          asset: normalizedAsset,
          quote,
          interval,
          limit: chartLimit,
        }),
        ...TREND_TIMEFRAMES.map((tf) =>
          deps.client
            .getKlines({ asset: normalizedAsset, quote, interval: tf, limit: 30 })
            .then((rows) => ({ timeframe: tf, closes: rows.map((c) => c.close) }))
            .catch(() => ({ timeframe: tf, closes: [] as number[] })),
        ),
      ])

      const comparisons = comparePriceToZones(spot.price, zones)
      const trends: TimeframeTrend[] = trendSeries.map((series) => ({
        timeframe: series.timeframe,
        bias: biasFromCloses(series.closes),
        structure: describeStructure(series.closes),
      }))

      return {
        spot,
        ticker24h,
        analysisId: analysisIdUsed,
        asset: normalizedAsset,
        zones: comparisons,
        series: {
          interval,
          range,
          candles,
        },
        trends,
        summary: summarizeZoneComparisons(comparisons),
      }
    },
  }
}
