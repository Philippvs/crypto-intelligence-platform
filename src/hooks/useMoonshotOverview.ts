import { useQuery } from '@tanstack/react-query'

import { getMoonshotOverview } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

export function useMoonshotOverview(enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('moonshot', 'overview'),
    queryFn: getMoonshotOverview,
    enabled,
  })
}
