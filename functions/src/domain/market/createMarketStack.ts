import { createAnalysisRepository } from '../analyses/repository'
import { createBinancePublicMarketClient } from './client'
import { createMarketSnapshotRepository } from './repository'
import { createMarketService, type MarketService } from './service'

/** Market stack without YouTube secrets — for authenticated SPA callables. */
export function createMarketStack(): MarketService {
  const analyses = createAnalysisRepository()
  return createMarketService({
    client: createBinancePublicMarketClient(),
    snapshots: createMarketSnapshotRepository(),
    analyses,
  })
}
