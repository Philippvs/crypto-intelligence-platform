import { useQuery } from '@tanstack/react-query'

import { getMoonshotCoin } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

export function useMoonshotCoin(coinId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('moonshot', 'coin', coinId),
    queryFn: () => getMoonshotCoin(coinId),
    enabled,
  })
}
