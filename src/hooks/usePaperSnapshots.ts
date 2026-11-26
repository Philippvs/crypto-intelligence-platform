import { useQuery } from '@tanstack/react-query'

import { listPaperSnapshots } from '../data/paperTradingApi'
import { queryKeyOf } from './queryKeys'

export function usePaperSnapshots(userId: string | null, signedIn: boolean) {
  return useQuery({
    queryKey: queryKeyOf('paperTrading', 'snapshots', userId),
    enabled: signedIn && userId !== null,
    queryFn: () => {
      if (!userId) throw new Error('userId required')
      return listPaperSnapshots(userId)
    },
  })
}
