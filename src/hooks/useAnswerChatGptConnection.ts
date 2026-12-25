import { useMutation } from '@tanstack/react-query'

import { answerChatGptConnection } from '../data/chatgptApi'

export function useAnswerChatGptConnection() {
  return useMutation({ mutationFn: answerChatGptConnection })
}
