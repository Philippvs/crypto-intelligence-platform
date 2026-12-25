import { useQuery } from '@tanstack/react-query'

import { canDecideMoonshot } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

export function useCanDecideMoonshot(userId: string | null) {
  return useQuery({
    queryKey: queryKeyOf('userProfile', 'canDecideMoonshot', userId),
    queryFn: () => (userId === null ? false : canDecideMoonshot(userId)),
    enabled: userId !== null,
  })
}
