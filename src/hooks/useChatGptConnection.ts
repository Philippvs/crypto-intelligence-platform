import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { disconnectChatGpt, getChatGptConnection } from '../data/chatgptApi'
import { queryKeyOf } from './queryKeys'

const queryKey = queryKeyOf('userProfile', 'chatGptConnection')

export function useChatGptConnection(enabled: boolean) {
  return useQuery({ queryKey, queryFn: getChatGptConnection, enabled })
}

export function useDisconnectChatGpt() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: disconnectChatGpt,
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
}
