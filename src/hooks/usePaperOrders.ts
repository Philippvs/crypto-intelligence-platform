import { useQuery } from '@tanstack/react-query'

import { listPaperOrders } from '../data/paperTradingApi'
import { queryKeyOf } from './queryKeys'

export function usePaperOrders(userId: string | null, signedIn: boolean) {
  return useQuery({
    queryKey: queryKeyOf('paperTrading', 'orders', userId),
    enabled: signedIn && userId !== null,
    queryFn: () => {
      if (!userId) throw new Error('userId required')
      return listPaperOrders(userId)
    },
  })
}
