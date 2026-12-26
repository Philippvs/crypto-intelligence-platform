import { useQuery } from '@tanstack/react-query'

import { canEditMoonshot } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

export function useCanEditMoonshot(userId: string | null) {
  return useQuery({
    queryKey: queryKeyOf('userProfile', 'canEditMoonshot', userId),
    queryFn: () => (userId === null ? false : canEditMoonshot(userId)),
    enabled: userId !== null,
  })
}
