import { createBinancePublicMarketClient } from '../market/client'
import { createBinanceMarketDataProvider } from './marketData'
import { createPaperTradingRepository } from './repository'
import { createPaperRefreshService, type PaperRefreshService } from './refresh'
import { createPaperTradingService, type PaperTradingService } from './service'

export function createPaperTradingStack(): PaperTradingService {
  return createPaperTradingService({
    repository: createPaperTradingRepository(),
  })
}

export function createPaperRefreshStack(): PaperRefreshService {
  const repository = createPaperTradingRepository()
  const marketData = createBinanceMarketDataProvider(createBinancePublicMarketClient())
  return createPaperRefreshService({ repository, marketData })
}
