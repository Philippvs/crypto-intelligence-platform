import { useQuery } from '@tanstack/react-query'

import { getResearchRun } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

const ACTIVE_REFRESH_MS = 30_000

export function useResearchRun(runId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('moonshot', 'research', runId),
    queryFn: () => getResearchRun(runId),
    enabled,
    refetchInterval: ({ state }) => {
      const status = state.data?.run.status
      return status === 'RUNNING' || status === 'PENDING' ? ACTIVE_REFRESH_MS : false
    },
  })
}
