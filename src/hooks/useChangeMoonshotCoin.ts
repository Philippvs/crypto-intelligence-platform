import { useMutation, useQueryClient } from '@tanstack/react-query'

import { changeMoonshotCoin } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

export function useChangeMoonshotCoin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: changeMoonshotCoin,
    // Also after an error: a refused change usually means that the page is out of date.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeyOf('moonshot') }),
  })
}
