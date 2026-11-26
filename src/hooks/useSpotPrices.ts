import { useQuery } from '@tanstack/react-query'

import { getSpotPrices } from '../data/getSpotPrice'
import { queryKeyOf } from './queryKeys'

export function useSpotPrices(assets: readonly string[], enabled: boolean) {
  const sorted = [...assets].map((asset) => asset.toUpperCase()).sort()
  return useQuery({
    queryKey: queryKeyOf('spotPrices', ...sorted),
    queryFn: () => getSpotPrices(sorted),
    enabled: enabled && sorted.length > 0,
    refetchInterval: 60_000,
  })
}
