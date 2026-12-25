import { createPublicMarketClient } from '../market/publicMarketClient'
import { createPaperCloseService, type PaperCloseService } from './closePosition'
import { createMarketDataProvider } from './marketData'
import { createPaperTradingRepository } from './repository'
import { createPaperRefreshService, type PaperRefreshService } from './refresh'
import { createPaperTradingService, type PaperTradingService } from './service'

export function createPaperTradingStack(): PaperTradingService {
  return createPaperTradingService({
    repository: createPaperTradingRepository(),
    marketData: createMarketDataProvider(createPublicMarketClient()),
  })
}

export function createPaperRefreshStack(): PaperRefreshService {
  const repository = createPaperTradingRepository()
  const marketData = createMarketDataProvider(createPublicMarketClient())
  return createPaperRefreshService({ repository, marketData })
}

export function createPaperCloseStack(): PaperCloseService {
  const repository = createPaperTradingRepository()
  const marketData = createMarketDataProvider(createPublicMarketClient())
  const refresh = createPaperRefreshService({ repository, marketData })
  return createPaperCloseService({ repository, marketData, refresh })
}
