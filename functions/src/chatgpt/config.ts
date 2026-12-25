/**
 * Everything ChatGPT needs is served from the app's own domain (see the rewrites in firebase.json
 * and the proxy in vite.config.ts), because OAuth metadata must live at the root of a host.
 */
export const CHATGPT_PATHS = {
  mcp: '/chatgpt/mcp',
  authorize: '/oauth/authorize',
  token: '/oauth/token',
  resourceMetadata: '/.well-known/oauth-protected-resource',
  serverMetadata: '/.well-known/oauth-authorization-server',
  /** Page of the app that asks the user for consent. */
  consent: '/connect/chatgpt',
} as const

/**
 * ChatGPT identifies itself with this document instead of registering a client. Its content is
 * pinned here: no other client and no other redirect address is accepted.
 * https://developers.openai.com/apps-sdk/build/auth
 */
export const CHATGPT_CLIENT = {
  id: 'https://chatgpt.com/oauth/client.json',
  redirectUri: 'https://chatgpt.com/connector_platform_oauth_redirect',
} as const

export const CHATGPT_SCOPE = 'moonshot'
/** Asked for by clients that want a refresh token. They always get one. */
export const OFFLINE_SCOPE = 'offline_access'

export type ChatGptConfig = {
  /** OAuth issuer and origin of the app, without a trailing slash. */
  issuer: string
  /** Address of the MCP server. Tokens are valid for this address only. */
  resource: string
  resourceMetadataUrl: string
}

export function createChatGptConfig(origin: string): ChatGptConfig {
  return {
    issuer: origin,
    resource: `${origin}${CHATGPT_PATHS.mcp}`,
    resourceMetadataUrl: `${origin}${CHATGPT_PATHS.resourceMetadata}${CHATGPT_PATHS.mcp}`,
  }
}

export function chatGptConfigFromEnvironment(): ChatGptConfig {
  // Local app port, see scripts/emulator-ports.mjs.
  if (process.env.FUNCTIONS_EMULATOR === 'true') return createChatGptConfig('http://127.0.0.1:3100')
  const projectId = process.env.GCLOUD_PROJECT
  if (projectId === undefined || projectId === '') throw new Error('GCLOUD_PROJECT is not set')
  return createChatGptConfig(`https://${projectId}.web.app`)
}
