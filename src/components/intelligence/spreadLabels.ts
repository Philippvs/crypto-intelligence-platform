type Cluster = { sum: number; count: number }

const centerOf = (cluster: Cluster): number => cluster.sum / cluster.count

/**
 * Moves labels as little as possible so neighbors are `gap` apart and all stay within bounds.
 * Overlapping labels spread around their common center. Results keep the input order.
 */
export function spreadLabels(
  positions: readonly number[],
  gap: number,
  top: number,
  bottom: number,
): number[] {
  const count = positions.length
  const step = count > 1 ? Math.min(gap, (bottom - top) / (count - 1)) : gap
  const order = positions.map((_, index) => index).sort((a, b) => positions[a]! - positions[b]!)

  // With the required offsets subtracted, "far enough apart" becomes "not decreasing".
  const clusters: Cluster[] = []
  order.forEach((index, rank) => {
    let cluster: Cluster = { sum: positions[index]! - rank * step, count: 1 }
    let previous = clusters.at(-1)
    while (previous !== undefined && centerOf(previous) > centerOf(cluster)) {
      clusters.pop()
      cluster = { sum: previous.sum + cluster.sum, count: previous.count + cluster.count }
      previous = clusters.at(-1)
    }
    clusters.push(cluster)
  })

  const placed = new Array<number>(count)
  const maxBase = bottom - (count - 1) * step
  clusters
    .flatMap((cluster) => new Array<number>(cluster.count).fill(centerOf(cluster)))
    .forEach((base, rank) => {
      placed[order[rank]!] = Math.min(Math.max(base, top), maxBase) + rank * step
    })
  return placed
}
