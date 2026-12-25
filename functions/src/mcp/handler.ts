import type { IncomingMessage, ServerResponse } from 'node:http'

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Request } from 'firebase-functions/v2/https'

import { isAuthorizedBearer } from './auth'
import { createMcpServer, type McpServerDeps } from './server'

export type McpHandlerOptions = {
  expectedBearerToken: string
  deps: McpServerDeps
}

type JsonBody = Record<string, unknown> | unknown[] | string | number | boolean | null

function readAuthorizationHeader(req: IncomingMessage): string | undefined {
  const value = req.headers.authorization
  if (Array.isArray(value)) return value[0]
  return value
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  if (res.headersSent) return
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

function sendUnauthorized(res: ServerResponse): void {
  res.setHeader('WWW-Authenticate', 'Bearer')
  sendJson(res, 401, {
    jsonrpc: '2.0',
    error: { code: -32001, message: 'Unauthorized' },
    id: null,
  })
}

function sendMethodNotAllowed(res: ServerResponse): void {
  res.setHeader('Allow', 'POST')
  sendJson(res, 405, {
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Method not allowed. Stateless MCP endpoint accepts POST only.',
    },
    id: null,
  })
}

/**
 * Stateless Streamable HTTP MCP handler for Firebase `onRequest`.
 * Does not log Authorization headers or bearer token values.
 */
export async function handleMcpHttpRequest(
  req: Request | IncomingMessage,
  res: ServerResponse,
  options: McpHandlerOptions,
): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }

  if (!isAuthorizedBearer(readAuthorizationHeader(req), options.expectedBearerToken)) {
    sendUnauthorized(res)
    return
  }

  await serveMcpRequest(req, res, () => createMcpServer(options.deps))
}

/** Answers one POST of a caller who is already authenticated. */
export async function serveMcpRequest(
  req: Request | IncomingMessage,
  res: ServerResponse,
  createServer: () => McpServer,
): Promise<void> {
  if (req.method !== 'POST') {
    sendMethodNotAllowed(res)
    return
  }

  const server = createServer()
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })

  const cleanup = (): void => {
    void transport.close()
    void server.close()
  }
  res.on('close', cleanup)

  try {
    await server.connect(transport)
    const preParsedBody = 'body' in req ? (req.body as JsonBody | undefined) : undefined
    await transport.handleRequest(req, res, preParsedBody)
  } catch (error) {
    console.error('[mcp] request failed', error instanceof Error ? error.message : 'unknown')
    sendJson(res, 500, {
      jsonrpc: '2.0',
      error: { code: -32603, message: 'Internal server error' },
      id: null,
    })
  }
}
