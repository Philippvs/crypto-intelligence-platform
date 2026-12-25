import { useQuery } from '@tanstack/react-query'

import { listMoonshotRuns } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

const ACTIVE_REFRESH_MS = 30_000

export function useMoonshotRuns(enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('moonshot', 'runs'),
    queryFn: () => listMoonshotRuns(),
    enabled,
    // Grok writes while the page is open.
    refetchInterval: ({ state }) => {
      const runs = state.data
      if (runs === undefined) return false
      const active = [...runs.discovery, ...runs.research, ...runs.agents].some(
        (run) => run.status === 'RUNNING' || run.status === 'PENDING',
      )
      return active ? ACTIVE_REFRESH_MS : false
    },
  })
}
