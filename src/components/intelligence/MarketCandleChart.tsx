import type * as React from 'react'

import type { ChartZoom, MarketOverview } from '../../data/marketSchemas'
import { ChartSelectionOverlay } from './ChartSelectionOverlay'
import { formatPeriod, MIN_ZOOM_CANDLES } from './chartZoom'
import { ChartHeader, ZoomHint } from './marketChart.styles'
import { Meta, SegmentButton } from './workspace.styles'
import { buildChartLayout, type ZoneHorizonFilter } from './zoneChartMath'

export type MarketCandleChartProps = {
  overview: MarketOverview
  zoneFilter?: ZoneHorizonFilter
  zoom: ChartZoom | undefined
  onZoomChange: (zoom: ChartZoom | undefined) => void
}

const UP = '#1f6b4a'
const DOWN = '#9b2f2f'
const GRID = 'rgba(200, 206, 214, 0.55)'
const SPOT = '#12151a'
const SUPPORT = 'rgba(31, 107, 74, 0.16)'
const RESISTANCE = 'rgba(155, 47, 47, 0.14)'
const SUPPORT_LONG = 'rgba(31, 107, 74, 0.08)'
const RESISTANCE_LONG = 'rgba(155, 47, 47, 0.08)'

function bandFill(role: 'support' | 'resistance', bucket: string): string {
  if (role === 'support') return bucket === 'long_term' ? SUPPORT_LONG : SUPPORT
  return bucket === 'long_term' ? RESISTANCE_LONG : RESISTANCE
}

export const MarketCandleChart: React.FunctionComponent<MarketCandleChartProps> = ({
  overview,
  zoneFilter = 'all',
  zoom,
  onZoomChange,
}) => {
  const width = 1100
  const height = 436
  const layout = buildChartLayout(overview, width, height, zoneFilter, zoom)
  const volumeBottom = layout.volumeTop + layout.volumeHeight
  const { interval } = overview.series
  const firstCandle = layout.candles[0]
  const lastCandle = layout.candles.at(-1)
  const period =
    firstCandle !== undefined && lastCandle !== undefined
      ? formatPeriod(firstCandle.openTime, lastCandle.openTime, interval)
      : 'No candles'
  const plotRight = width - layout.padRight
  const plotBottom = layout.padTop + layout.plotHeight

  return (
    <>
      <ChartHeader>
        <Meta aria-live="polite">{period}</Meta>
        {layout.isZoomed ? (
          <SegmentButton
            type="button"
            onClick={() => {
              onZoomChange(undefined)
            }}
          >
            Reset zoom
          </SegmentButton>
        ) : layout.candles.length > MIN_ZOOM_CANDLES ? (
          <ZoomHint>Drag across the chart to zoom</ZoomHint>
        ) : null}
      </ChartHeader>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${overview.asset} candlestick chart with ${zoneFilter} horizon zones, ${period}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
      >
        {layout.yTicks.map((tick) => {
          const y =
            layout.padTop + ((layout.yMax - tick) / (layout.yMax - layout.yMin)) * layout.plotHeight
          return (
            <g key={tick}>
              <line
                x1={layout.padLeft}
                x2={plotRight}
                y1={y}
                y2={y}
                stroke={GRID}
                strokeWidth={1}
              />
              <text
                x={plotRight + 8}
                y={y + 3}
                fill="#4a5562"
                fontFamily="IBM Plex Mono, Menlo, monospace"
                fontSize="11"
              >
                {tick >= 1000 ? tick.toFixed(0) : tick.toFixed(3)}
              </text>
            </g>
          )
        })}

        {layout.timeTicks.map((tick) => (
          <g key={tick.x}>
            <line
              x1={tick.x}
              x2={tick.x}
              y1={layout.padTop}
              y2={volumeBottom}
              stroke={GRID}
              strokeWidth={1}
            />
            <text
              x={tick.x}
              y={volumeBottom + 17}
              fill="#4a5562"
              fontFamily="IBM Plex Mono, Menlo, monospace"
              fontSize="11"
              textAnchor="middle"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {layout.focusZones.map((zone) => (
          <g key={zone.id}>
            <rect
              x={layout.padLeft}
              y={zone.yTop}
              width={plotRight - layout.padLeft}
              height={zone.yBottom - zone.yTop}
              fill={bandFill(zone.role, zone.horizonBucket)}
            />
            <text
              x={plotRight + 8}
              y={(zone.yTop + zone.yBottom) / 2 + 4}
              fill={zone.role === 'support' ? '#1f6b4a' : '#9b2f2f'}
              fontFamily="IBM Plex Mono, Menlo, monospace"
              fontSize="10"
            >
              {zone.role === 'support' ? 'S' : 'R'} {zone.label}
            </text>
          </g>
        ))}

        {layout.points.map((point) => {
          const up = point.close >= point.open
          const color = up ? UP : DOWN
          const bodyTop =
            layout.padTop +
            ((layout.yMax - Math.max(point.open, point.close)) / (layout.yMax - layout.yMin)) *
              layout.plotHeight
          const bodyBottom =
            layout.padTop +
            ((layout.yMax - Math.min(point.open, point.close)) / (layout.yMax - layout.yMin)) *
              layout.plotHeight
          const highY =
            layout.padTop +
            ((layout.yMax - point.high) / (layout.yMax - layout.yMin)) * layout.plotHeight
          const lowY =
            layout.padTop +
            ((layout.yMax - point.low) / (layout.yMax - layout.yMin)) * layout.plotHeight
          const bodyH = Math.max(bodyBottom - bodyTop, 1)
          const volH = (point.volume / layout.volumeMax) * layout.volumeHeight
          return (
            <g key={point.openTime}>
              <line x1={point.x} x2={point.x} y1={highY} y2={lowY} stroke={color} strokeWidth={1} />
              <rect
                x={point.x - layout.candleWidth / 2}
                y={bodyTop}
                width={layout.candleWidth}
                height={bodyH}
                fill={color}
              />
              <rect
                x={point.x - layout.candleWidth / 2}
                y={layout.volumeTop + layout.volumeHeight - volH}
                width={layout.candleWidth}
                height={volH}
                fill={color}
                opacity={0.35}
              />
            </g>
          )
        })}

        {layout.spotInView ? (
          <line
            x1={layout.padLeft}
            x2={plotRight}
            y1={layout.spotY}
            y2={layout.spotY}
            stroke={SPOT}
            strokeWidth={1}
            strokeDasharray="3 4"
            opacity={0.65}
          />
        ) : null}
        <line
          x1={layout.padLeft}
          x2={layout.padLeft}
          y1={layout.padTop}
          y2={plotBottom}
          stroke={GRID}
          strokeWidth={1}
        />
        <line
          x1={layout.padLeft}
          x2={plotRight}
          y1={plotBottom}
          y2={plotBottom}
          stroke={GRID}
          strokeWidth={1}
        />

        {layout.candles.length > MIN_ZOOM_CANDLES ? (
          <ChartSelectionOverlay
            layout={layout}
            interval={interval}
            onSelect={onZoomChange}
            onReset={() => {
              if (zoom !== undefined) onZoomChange(undefined)
            }}
          />
        ) : null}
      </svg>
    </>
  )
}
