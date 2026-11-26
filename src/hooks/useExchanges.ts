import { useQuery } from '@tanstack/react-query'

import { listExchanges } from '../data/listExchanges'
import { queryKeyOf } from './queryKeys'

export function useExchanges(userId: string | null) {
  return useQuery({
    queryKey: queryKeyOf('exchanges', userId ?? 'anonymous'),
    queryFn: () => {
      if (userId === null) throw new Error('Sign in required')
      return listExchanges(userId)
    },
    enabled: userId !== null,
  })
}
