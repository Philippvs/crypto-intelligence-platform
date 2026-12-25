import { useQuery } from '@tanstack/react-query'

import { listOpenPaperBrackets } from '../data/paperTradingApi'
import { queryKeyOf } from './queryKeys'

export function usePaperBrackets(userId: string | null, signedIn: boolean) {
  return useQuery({
    queryKey: queryKeyOf('paperTrading', 'brackets', userId),
    enabled: signedIn && userId !== null,
    queryFn: () => {
      if (!userId) throw new Error('userId required')
      return listOpenPaperBrackets(userId)
    },
  })
}
