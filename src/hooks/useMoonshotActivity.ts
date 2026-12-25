import { useQuery } from '@tanstack/react-query'

import { listMoonshotActivity } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

export function useMoonshotActivity(enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('moonshot', 'activity'),
    queryFn: () => listMoonshotActivity(),
    enabled,
  })
}
