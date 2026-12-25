import type * as React from 'react'
import { useEffect, useState } from 'react'

import type { ChartInterval, ChartZoom } from '../../data/marketSchemas'
import { summarizeSelection, zoomForSelection } from './chartZoom'
import { SelectionSurface } from './marketChart.styles'
import type { ChartLayout } from './zoneChartMath'

export type ChartSelectionOverlayProps = {
  layout: ChartLayout
  interval: ChartInterval
  onSelect: (zoom: ChartZoom) => void
  onReset: () => void
}

/** `startX` and `currentX` are in chart units. */
type Drag = { startX: number; currentX: number; moved: boolean }

/** Screen pixels before a press counts as a drag, so clicks never flash a selection. */
const DRAG_THRESHOLD_PX = 4
const LABEL_CHAR_WIDTH = 6.6
const LABEL_PADDING = 8
const LABEL_HEIGHT = 38

/** Owns the drag, so moving the mouse never re-renders the candles below. */
export const ChartSelectionOverlay: React.FunctionComponent<ChartSelectionOverlayProps> = ({
  layout,
  interval,
  onSelect,
  onReset,
}) => {
  const [drag, setDrag] = useState<Drag | null>(null)
  const isDragging = drag !== null

  useEffect(() => {
    if (!isDragging) return
    const cancelOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setDrag(null)
    }
    window.addEventListener('keydown', cancelOnEscape)
    return () => {
      window.removeEventListener('keydown', cancelOnEscape)
    }
  }, [isDragging])

  const left = layout.padLeft
  const right = layout.width - layout.padRight
  const top = layout.padTop
  const height = layout.volumeTop + layout.volumeHeight - top

  const unitsPerPixel = (surface: SVGRectElement): number =>
    (right - left) / surface.getBoundingClientRect().width
  const toChartX = (event: React.PointerEvent<SVGRectElement>): number =>
    left +
    (event.clientX - event.currentTarget.getBoundingClientRect().left) *
      unitsPerPixel(event.currentTarget)
  const toIndex = (x: number): number =>
    Math.min(Math.max(Math.floor((x - left) / layout.slot), 0), layout.candles.length - 1)
  const extendDrag = (current: Drag, event: React.PointerEvent<SVGRectElement>): Drag => {
    const currentX = toChartX(event)
    const distancePx = Math.abs(currentX - current.startX) / unitsPerPixel(event.currentTarget)
    return { ...current, currentX, moved: current.moved || distancePx >= DRAG_THRESHOLD_PX }
  }

  const renderSelection = (startX: number, currentX: number): React.ReactElement => {
    const anchor = toIndex(startX)
    const focus = toIndex(currentX)
    const x1 = left + Math.min(anchor, focus) * layout.slot
    const x2 = left + (Math.max(anchor, focus) + 1) * layout.slot
    const { period, detail } = summarizeSelection(layout.candles, anchor, focus, interval)
    const labelWidth = Math.max(period.length, detail.length) * LABEL_CHAR_WIDTH + 2 * LABEL_PADDING
    const labelX = Math.min(Math.max((x1 + x2 - labelWidth) / 2, left), right - labelWidth)
    return (
      <g pointerEvents="none" data-testid="chart-selection">
        <rect className="dimmed" x={left} y={top} width={x1 - left} height={height} />
        <rect className="dimmed" x={x2} y={top} width={Math.max(right - x2, 0)} height={height} />
        <line className="edge" x1={x1} x2={x1} y1={top} y2={top + height} />
        <line className="edge" x1={x2} x2={x2} y1={top} y2={top + height} />
        <rect
          className="label"
          x={labelX}
          y={top + 6}
          width={labelWidth}
          height={LABEL_HEIGHT}
          rx={2}
        />
        <text x={labelX + LABEL_PADDING} y={top + 21}>
          {period}
        </text>
        <text x={labelX + LABEL_PADDING} y={top + 36}>
          {detail}
        </text>
      </g>
    )
  }

  return (
    <SelectionSurface>
      <rect
        data-testid="chart-surface"
        x={left}
        y={top}
        width={right - left}
        height={height}
        fill="transparent"
        onPointerDown={(event) => {
          if (event.pointerType !== 'mouse' || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const x = toChartX(event)
          setDrag({ startX: x, currentX: x, moved: false })
        }}
        onPointerMove={(event) => {
          if (drag !== null) setDrag(extendDrag(drag, event))
        }}
        onPointerUp={(event) => {
          if (drag === null) return
          const { startX, currentX, moved } = extendDrag(drag, event)
          setDrag(null)
          if (!moved) return
          const zoom = zoomForSelection(layout.candles, toIndex(startX), toIndex(currentX))
          if (zoom !== null) onSelect(zoom)
        }}
        onLostPointerCapture={() => {
          setDrag(null)
        }}
        onDoubleClick={onReset}
      />
      {drag?.moved === true ? renderSelection(drag.startX, drag.currentX) : null}
    </SelectionSurface>
  )
}
