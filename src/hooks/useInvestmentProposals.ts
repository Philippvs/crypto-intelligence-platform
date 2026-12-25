import { useQuery } from '@tanstack/react-query'

import { listInvestmentProposals } from '../data/moonshotApi'
import { queryKeyOf } from './queryKeys'

export function useInvestmentProposals(enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('moonshot', 'proposals'),
    queryFn: () => listInvestmentProposals(),
    enabled,
  })
}
