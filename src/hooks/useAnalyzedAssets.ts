import { useQuery } from '@tanstack/react-query'

import { deskAssetsFromAnalyses, listAnalyzedAssets } from '../data/listAnalyzedAssets'
import { queryKeyOf } from './queryKeys'

export function useAnalyzedAssets(selectedAsset: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('analyzedAssets'),
    queryFn: listAnalyzedAssets,
    enabled,
    select: (assets) => deskAssetsFromAnalyses(assets, selectedAsset),
    placeholderData: () => deskAssetsFromAnalyses([], selectedAsset),
    staleTime: 30_000,
  })
}
