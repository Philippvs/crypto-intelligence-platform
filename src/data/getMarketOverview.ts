import { httpsCallable } from 'firebase/functions'
import * as v from 'valibot'

import { firebaseFunctions } from '../firebase'
import {
  marketOverviewSchema,
  type ChartInterval,
  type ChartRange,
  type MarketOverview,
} from './marketSchemas'

type GetMarketOverviewInput = {
  asset: string
  analysisId?: string
  interval?: ChartInterval
  range?: ChartRange
}

export async function getMarketOverview(input: GetMarketOverviewInput): Promise<MarketOverview> {
  const callable = httpsCallable<GetMarketOverviewInput, unknown>(
    firebaseFunctions,
    'getMarketOverview',
  )
  const result = await callable({
    asset: input.asset,
    analysisId: input.analysisId,
    interval: input.interval,
    range: input.range,
  })
  return v.parse(marketOverviewSchema, result.data)
}
