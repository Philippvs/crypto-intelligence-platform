import { useMutation, useQueryClient } from '@tanstack/react-query'

import { createExchange } from '../data/createExchange'
import type { CreateExchangeInput } from '../data/exchangeSchemas'
import { queryKeyOf } from './queryKeys'

export function useCreateExchange(userId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: CreateExchangeInput) => {
      if (userId === null) throw new Error('Sign in required')
      return createExchange(userId, input)
    },
    onSuccess: async () => {
      if (userId === null) return
      await queryClient.invalidateQueries({ queryKey: queryKeyOf('exchanges', userId) })
    },
  })
}
