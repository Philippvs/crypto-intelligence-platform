# Chart drag-to-zoom

Status: approved 2026-12-25

## Intent

Read individual moves in the market chart closely: drag over a time span with the mouse and the chart zooms into it.

## Approaches

1. **Extend the existing SVG chart (chosen).** Keeps zones, styling and bundle size.
2. Chart library: means rebuilding the chart and its zones, plus a new dependency.
3. Wheel zoom: conflicts with page scrolling.

## Behavior

- **Drag:** crosshair cursor. The selection stays bright and the rest is dimmed. A label shows from–to, candle count and price change in percent.
- **Release:** zooms to whole candles. The price scale fits the visible candles. Zones and the spot line show only where they fall inside that scale.
- **Deeper:** drag again. Minimum 5 candles; a click or a smaller selection does nothing.
- **Back:** double-click or "Reset zoom", shown beside the visible period. Esc cancels a drag.
- **Time axis:** always shown, with finer labels for shorter spans.
- **State:** the window lives in the URL as UTC milliseconds (`from` = open of the first candle, `to` = last millisecond of the last candle), so it survives the 60 s refresh and can be shared. Changing asset or visible range clears it. Changing the interval keeps it; if fewer than 5 loaded candles fall inside, the full chart shows.
- **Touch:** unchanged page scrolling. Only the mouse starts a selection.

## Constraints and non-goals

- Zoom shows only loaded candles (at most 1000, about 5.5 months at 4h). No extra history is fetched.
- No wheel zoom, panning or touch zoom.
- Without a zoom, the price scale stays as it is today.
- Navigation stays in the route file; components receive callbacks.
