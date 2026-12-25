import { useQuery } from '@tanstack/react-query'

import { listMoonshotProjects } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

export function useMoonshotProjects(enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('moonshot', 'projects'),
    queryFn: () => listMoonshotProjects(),
    enabled,
  })
}
