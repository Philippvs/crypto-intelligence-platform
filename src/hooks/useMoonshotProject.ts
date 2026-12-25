import { useQuery } from '@tanstack/react-query'

import { getMoonshotProject } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

export function useMoonshotProject(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('moonshot', 'project', projectId),
    queryFn: () => getMoonshotProject(projectId),
    enabled,
  })
}
