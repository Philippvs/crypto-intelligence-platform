import { useQuery } from '@tanstack/react-query'

import { ensurePaperAccount, getPaperAccount } from '../data/paperTradingApi'
import { queryKeyOf } from './queryKeys'

export function usePaperAccount(userId: string | null, signedIn: boolean) {
  return useQuery({
    queryKey: queryKeyOf('paperTrading', 'account', userId),
    enabled: signedIn && userId !== null,
    queryFn: async () => {
      if (!userId) throw new Error('userId required')
      const existing = await getPaperAccount(userId)
      if (existing) return existing
      const ensured = await ensurePaperAccount()
      return ensured.account
    },
  })
}
