import { useQuery } from '@tanstack/react-query'

import { listAnalysesByAsset } from '../data/listAnalyses'
import { queryKeyOf } from './queryKeys'

export function useLatestAnalyses(asset: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('analyses', asset),
    queryFn: () => listAnalysesByAsset(asset, 5),
    enabled: enabled && asset.length > 0,
  })
}
