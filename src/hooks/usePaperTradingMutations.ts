import { useMutation, useQueryClient } from '@tanstack/react-query'

import {
  cancelPaperOrder,
  closePaperPosition,
  createPaperOrder,
  refreshPaperTrading,
  updatePaperSettings,
} from '../data/paperTradingApi'
import { queryKeyOf } from './queryKeys'

function invalidatePaper(queryClient: ReturnType<typeof useQueryClient>, userId: string) {
  void queryClient.invalidateQueries({ queryKey: queryKeyOf('paperTrading') })
  void userId
}

export function useCreatePaperOrder(userId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createPaperOrder,
    onSuccess: () => {
      if (userId) invalidatePaper(queryClient, userId)
    },
  })
}

export function useCancelPaperOrder(userId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (orderId: string) => cancelPaperOrder(orderId),
    onSuccess: () => {
      if (userId) invalidatePaper(queryClient, userId)
    },
  })
}

export function useRefreshPaperTrading(userId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => refreshPaperTrading(),
    onSuccess: () => {
      if (userId) invalidatePaper(queryClient, userId)
    },
  })
}

export function useUpdatePaperSettings(userId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: updatePaperSettings,
    onSuccess: () => {
      if (userId) invalidatePaper(queryClient, userId)
    },
  })
}

export function useClosePaperPosition(userId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: closePaperPosition,
    // Even a rejected close may have processed new fills while catching up.
    onSettled: () => {
      if (userId) invalidatePaper(queryClient, userId)
    },
  })
}
