import { defineSecret } from 'firebase-functions/params'

/** Holds "none" while there is no key; deploying needs the secret to exist. */
export const githubToken = defineSecret('GITHUB_TOKEN')
export const coinMarketCapApiKey = defineSecret('COINMARKETCAP_API_KEY')

/** Functions that load figures of coins need both. */
export const figureSecrets = [githubToken, coinMarketCapApiKey]
export const figureKeys = () => ({
  github: githubToken.value(),
  coinMarketCap: coinMarketCapApiKey.value(),
})
