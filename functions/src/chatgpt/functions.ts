import { HttpsError, onCall, onRequest, type CallableRequest } from 'firebase-functions/v2/https'
import { z } from 'zod'

import { createMoonshotContext } from '../domain/moonshot/createMoonshotContext'
import { requireApprover } from '../domain/moonshot/decisions'
import { MoonshotError } from '../domain/moonshot/errors'
import { createDispatcher, grokWebhookKey, grokWebhookUrl } from '../moonshotCallables'
import { chatGptConfigFromEnvironment } from './config'
import { createFirestoreGrantStore } from './grants'
import { handleChatGptRequest } from './http'
import { answerAuthorization, disconnect, getConnection, type OAuthContext } from './oauth'

const options = { region: 'europe-west8', timeoutSeconds: 60, memory: '256MiB' } as const

const createOAuthContext = (): OAuthContext => ({
  grants: createFirestoreGrantStore(),
  config: chatGptConfigFromEnvironment(),
  now: () => new Date(),
})

/** MCP server and OAuth endpoints for ChatGPT, reached through the rewrites in firebase.json. */
export const chatgpt = onRequest(
  { ...options, invoker: 'public', secrets: [grokWebhookUrl, grokWebhookKey] },
  (request, response) =>
    handleChatGptRequest(request, response, {
      oauth: createOAuthContext(),
      moonshot: createMoonshotContext(),
      dispatcher: createDispatcher(),
    }),
)

function requireUser(request: CallableRequest<unknown>): string {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in required.')
  return request.auth.uid
}

const answerSchema = z.strictObject({ request: z.string().max(6000), allow: z.boolean() })

/** Consent page: the signed-in user allows or refuses the connection. */
export const answerChatGptConnection = onCall(options, async (request) => {
  const userId = requireUser(request)
  const parsed = answerSchema.safeParse(request.data)
  if (!parsed.success) throw new HttpsError('invalid-argument', 'Invalid request.')
  if (parsed.data.allow) {
    try {
      await requireApprover(createMoonshotContext(), userId)
    } catch (error) {
      if (!(error instanceof MoonshotError)) throw error
      throw new HttpsError('permission-denied', error.message)
    }
  }
  const redirectTo = await answerAuthorization(
    createOAuthContext(),
    userId,
    parsed.data.request,
    parsed.data.allow,
  )
  if (redirectTo === null) {
    throw new HttpsError('invalid-argument', 'This link is not valid. Start again in ChatGPT.')
  }
  return { redirectTo }
})

export const getChatGptConnection = onCall(options, (request) =>
  getConnection(createOAuthContext(), requireUser(request)),
)

export const disconnectChatGpt = onCall(options, async (request) => {
  await disconnect(createOAuthContext(), requireUser(request))
  return { ok: true as const }
})
