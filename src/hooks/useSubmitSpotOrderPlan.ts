import { useMutation, useQueryClient } from '@tanstack/react-query'

import {
  submitSpotOrderPlan,
  type SubmitSpotOrderPlanInput,
} from '../data/submitSpotOrderPlan'
import { queryKeyOf } from './queryKeys'

export function useSubmitSpotOrderPlan(userId: string | null) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: Omit<SubmitSpotOrderPlanInput, 'userId'>) => {
      if (userId === null) throw new Error('Sign in required')
      return submitSpotOrderPlan({ ...input, userId })
    },
    onSuccess: (result) => {
      if (userId === null || result.status !== 'accepted') return
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('paperTrading') })
    },
  })
}