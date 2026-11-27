import { useQuery } from '@tanstack/react-query'

import { getMarketOverview } from '../data/getMarketOverview'
import type { ChartInterval, ChartRange } from '../data/marketSchemas'
import { queryKeyOf } from './queryKeys'

export function useMarketOverview(
  asset: string,
  analysisId: string | undefined,
  enabled: boolean,
  interval: ChartInterval = '1d',
  range: ChartRange = '6M',
) {
  return useQuery({
    queryKey: queryKeyOf('marketOverview', asset, analysisId ?? 'latest', interval, range),
    queryFn: () => getMarketOverview({ asset, analysisId, interval, range }),
    enabled: enabled && asset.length > 0,
    refetchInterval: 60_000,
  })
}
