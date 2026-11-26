import { useQuery } from '@tanstack/react-query'

import { listPaperFills } from '../data/paperTradingApi'
import { queryKeyOf } from './queryKeys'

export function usePaperFills(userId: string | null, signedIn: boolean) {
  return useQuery({
    queryKey: queryKeyOf('paperTrading', 'fills', userId),
    enabled: signedIn && userId !== null,
    queryFn: () => {
      if (!userId) throw new Error('userId required')
      return listPaperFills(userId)
    },
  })
}
