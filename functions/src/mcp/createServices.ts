import { createAnalysisRepository } from '../domain/analyses/repository'
import { createAnalysisService } from '../domain/analyses/service'
import { createCoinMarketCapClient } from '../domain/coinmarketcap/client'
import { createCoinMarketCapService } from '../domain/coinmarketcap/service'
import { createGeckoTerminalClient } from '../domain/geckoterminal/client'
import { createGeckoTerminalService } from '../domain/geckoterminal/service'
import { createGitHubClient } from '../domain/github/client'
import { createGitHubService } from '../domain/github/service'
import { createPublicMarketClient } from '../domain/market/publicMarketClient'
import { createMarketSnapshotRepository } from '../domain/market/repository'
import { createResilientFetch } from '../domain/market/resilientFetch'
import { createMarketService } from '../domain/market/service'
import { createMoonshotContext, onchainSources } from '../domain/moonshot/createMoonshotContext'
import { createTelegramUserClient } from '../domain/telegram/client'
import { createTelegramMessageRepository } from '../domain/telegram/repository'
import { createTelegramService, type TelegramService } from '../domain/telegram/service'
import { createTradeSetupRepository } from '../domain/tradeSetups/repository'
import { createTradeSetupService } from '../domain/tradeSetups/service'
import { createYoutubeDataApiClient } from '../domain/youtube/client'
import { createYoutubeVideoRepository } from '../domain/youtube/repository'
import { createYoutubeService } from '../domain/youtube/service'
import type { McpServerDeps } from './server'

export type TelegramAuthConfig = {
  apiId: number
  apiHash: string
  session: string
}

function isTelegramAuthConfigured(
  auth: TelegramAuthConfig | undefined,
): auth is TelegramAuthConfig {
  return (
    auth !== undefined &&
    Number.isFinite(auth.apiId) &&
    auth.apiId > 0 &&
    auth.apiHash.trim().length > 0 &&
    auth.session.trim().length > 0
  )
}

export function createMcpServerDeps(
  apiKeys: { youtube: string; coinMarketCap: string; github: string },
  telegramAuth?: TelegramAuthConfig,
): McpServerDeps {
  const analysisRepository = createAnalysisRepository()
  const youtubeService = createYoutubeService({
    client: createYoutubeDataApiClient(apiKeys.youtube),
    repository: createYoutubeVideoRepository(),
  })
  const analysisService = createAnalysisService({
    repository: analysisRepository,
  })
  const marketService = createMarketService({
    client: createPublicMarketClient(),
    snapshots: createMarketSnapshotRepository(),
    analyses: analysisRepository,
  })

  const telegramRepository = createTelegramMessageRepository()
  let telegramService: TelegramService

  if (isTelegramAuthConfigured(telegramAuth)) {
    telegramService = createTelegramService({
      client: createTelegramUserClient(telegramAuth),
      repository: telegramRepository,
    })
  } else {
    telegramService = createTelegramService({
      client: {
        async fetchChannelMessages() {
          throw new Error(
            'Telegram is not configured. Set TELEGRAM_API_ID, TELEGRAM_API_HASH, TELEGRAM_SESSION secrets and re-run functions/scripts/telegram-login.mjs if needed.',
          )
        },
      },
      repository: telegramRepository,
    })
  }

  const tradeSetupService = createTradeSetupService({
    repository: createTradeSetupRepository(),
  })

  return {
    youtubeService,
    defiLlamaService: onchainSources.defiLlama,
    goPlusService: onchainSources.goPlus,
    dexScreenerService: onchainSources.dexScreener,
    geckoTerminalService: createGeckoTerminalService({ client: createGeckoTerminalClient() }),
    gitHubService: createGitHubService({ client: createGitHubClient(apiKeys.github) }),
    coinMarketCapService: createCoinMarketCapService({
      client: createCoinMarketCapClient(apiKeys.coinMarketCap, createResilientFetch()),
    }),
    analysisService,
    marketService,
    telegramService,
    tradeSetupService,
    moonshot: createMoonshotContext(),
  }
}
