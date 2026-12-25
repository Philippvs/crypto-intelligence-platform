import type { IncomingMessage, ServerResponse } from 'node:http'

import type { Request } from 'firebase-functions/v2/https'

import type { MoonshotContext } from '../domain/moonshot/context'
import { requireApprover } from '../domain/moonshot/decisions'
import type { ResearchDispatcher } from '../domain/moonshot/dispatch'
import { MoonshotError } from '../domain/moonshot/errors'
import { extractBearerToken } from '../mcp/auth'
import { serveMcpRequest } from '../mcp/handler'
import { CHATGPT_PATHS, CHATGPT_SCOPE } from './config'
import {
  exchangeToken,
  resourceMetadata,
  serverMetadata,
  startAuthorization,
  verifyAccessToken,
  type OAuthContext,
} from './oauth'
import { createChatGptMcpServer } from './server'

export type ChatGptDeps = {
  oauth: OAuthContext
  moonshot: MoonshotContext
  dispatcher: ResearchDispatcher
}

function send(res: ServerResponse, status: number, body: object): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

/** Serves the MCP server for ChatGPT and the OAuth endpoints it signs in with. */
export async function handleChatGptRequest(
  req: Request | IncomingMessage,
  res: ServerResponse,
  deps: ChatGptDeps,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const { config } = deps.oauth
  const route = `${req.method ?? 'GET'} ${url.pathname}`

  try {
    switch (route) {
      case `GET ${CHATGPT_PATHS.resourceMetadata}`:
      case `GET ${CHATGPT_PATHS.resourceMetadata}${CHATGPT_PATHS.mcp}`:
        return send(res, 200, resourceMetadata(config))
      case `GET ${CHATGPT_PATHS.serverMetadata}`:
        return send(res, 200, serverMetadata(config))
      case `GET ${CHATGPT_PATHS.authorize}`: {
        const outcome = startAuthorization(config, url.searchParams)
        if (outcome.type === 'refused') {
          return send(res, 400, { error: 'invalid_request', error_description: outcome.message })
        }
        res.statusCode = 302
        res.setHeader('Location', outcome.url)
        res.setHeader('Cache-Control', 'no-store')
        res.end()
        return
      }
      case `POST ${CHATGPT_PATHS.token}`: {
        const answer = await exchangeToken(deps.oauth, 'body' in req ? req.body : undefined)
        return send(res, answer.status, answer.body)
      }
    }
    if (url.pathname === CHATGPT_PATHS.mcp) return await handleMcp(req, res, deps)
    send(res, 404, { error: 'not_found' })
  } catch (error) {
    console.error('[chatgpt] request failed', error instanceof Error ? error.message : 'unknown')
    if (!res.headersSent) send(res, 500, { error: 'server_error' })
  }
}

async function handleMcp(
  req: Request | IncomingMessage,
  res: ServerResponse,
  { oauth, moonshot, dispatcher }: ChatGptDeps,
): Promise<void> {
  const token = extractBearerToken(req.headers.authorization)
  const userId = token === null ? null : await verifyAccessToken(oauth, token)
  if (userId === null) {
    const problem = token === null ? '' : 'error="invalid_token", '
    res.setHeader(
      'WWW-Authenticate',
      `Bearer ${problem}resource_metadata="${oauth.config.resourceMetadataUrl}", scope="${CHATGPT_SCOPE}"`,
    )
    return send(res, 401, {
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Unauthorized' },
      id: null,
    })
  }
  // On every request, so that taking the role away works at once.
  try {
    await requireApprover(moonshot, userId)
  } catch (error) {
    if (!(error instanceof MoonshotError)) throw error
    return send(res, 403, {
      jsonrpc: '2.0',
      error: { code: -32003, message: error.message },
      id: null,
    })
  }
  await serveMcpRequest(req, res, () =>
    createChatGptMcpServer({ moonshot: { ...moonshot, via: 'chatgpt' }, dispatcher, userId }),
  )
}
