import { useMutation, useQueryClient } from '@tanstack/react-query'

import { submitMoonshotDecision } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

export function useMoonshotDecision() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: submitMoonshotDecision,
    // A refused decision usually means that the page is out of date.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeyOf('moonshot') }),
  })
}
