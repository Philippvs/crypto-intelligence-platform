import { defineSecret } from 'firebase-functions/params'

/** Holds "none" while there is no key; deploying needs the secret to exist. */
export const githubToken = defineSecret('GITHUB_TOKEN')
export const coinMarketCapApiKey = defineSecret('COINMARKETCAP_API_KEY')

/** Functions that load figures of coins need both. */
export const figureSecrets = [githubToken, coinMarketCapApiKey]
/** Reading the project list of DefiLlama takes about 260 MB for a moment. */
export const FIGURE_MEMORY = '512MiB' as const
export const figureKeys = () => ({
  github: githubToken.value(),
  coinMarketCap: coinMarketCapApiKey.value(),
})
