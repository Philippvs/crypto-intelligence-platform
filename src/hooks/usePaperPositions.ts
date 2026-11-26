import { useQuery } from '@tanstack/react-query'

import { listPaperPositions } from '../data/paperTradingApi'
import { queryKeyOf } from './queryKeys'

export function usePaperPositions(userId: string | null, signedIn: boolean) {
  return useQuery({
    queryKey: queryKeyOf('paperTrading', 'positions', userId),
    enabled: signedIn && userId !== null,
    queryFn: () => {
      if (!userId) throw new Error('userId required')
      return listPaperPositions(userId)
    },
  })
}
