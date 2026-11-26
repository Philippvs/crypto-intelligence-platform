import { useQuery } from '@tanstack/react-query'

import { listTradeSetupsForDesk } from '../data/listTradeSetups'
import { queryKeyOf } from './queryKeys'

export function useTradeSetups(enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('tradeSetups', 'desk'),
    queryFn: () => listTradeSetupsForDesk(),
    enabled,
  })
}
