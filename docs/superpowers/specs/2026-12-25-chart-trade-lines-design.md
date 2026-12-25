# Open trades in the market chart

Status: approved 2026-12-25

## Intent

See at a glance where price sits relative to the entries, stops and targets of open Paper trades.

## Approaches

1. **Widen the price scale to include the lines (chosen).** Every line sits at its true height. Candles get flatter when a target is far away.
2. Pin distant lines to the chart edge: larger candles, but lines at the wrong height.

## Behavior

- **Toggles:** a row above the chart with one toggle per open trade ("Trade 1 · in position"), oldest first, plus "Manual orders" for orders without a setup. Several can be on. All start off. No row without open trades.
- **Lines:** average entry solid blue, open buys dashed blue, take-profits and sells dashed green, stop dashed red. Only live orders are drawn; filled buys count toward the average entry.
- **Labels:** one tag per line on the right. Tags move apart when prices are close and carry the trade number when several trades are on. The right margin grows so zone labels are no longer cut off.
- **Scale:** includes every active line, also while zoomed. Without active trades the scale is unchanged.
- **State:** active toggles live in the URL (`trades`). They survive reload, zoom, interval and range changes. Changing the coin clears them. IDs of closed trades are ignored.

## Details

- Paper fills happen at the limit price, so a trade's average entry is the quantity-weighted limit price of its filled buys.
- Paper keeps one position per coin. A manually bought position therefore shows the coin's average entry, labeled "Avg entry".
- If trade details cannot be loaded, open orders are still offered as trades, without a state.
