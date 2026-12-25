import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

import { z } from 'zod'

import {
  CHATGPT_CLIENT,
  CHATGPT_PATHS,
  CHATGPT_SCOPE,
  OFFLINE_SCOPE,
  type ChatGptConfig,
} from './config'
import type { ChatGptGrant, GrantStore } from './grants'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const CODE_LIFETIME = 5 * MINUTE
const ACCESS_LIFETIME = 60 * MINUTE
const REFRESH_LIFETIME = 30 * DAY
/** A lost answer may be asked for again; later reuse means that the token was stolen. */
const REFRESH_RETRY_WINDOW = MINUTE
const MAX_ACCESS_TOKENS = 3

export type OAuthContext = { grants: GrantStore; config: ChatGptConfig; now: () => Date }

const hashOf = (value: string): string => createHash('sha256').update(value).digest('base64url')

function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

/** `<grant id>.<secret>`: the id finds the grant, the hash of the whole value proves it. */
const newSecret = (grantId: string): string => `${grantId}.${randomBytes(32).toString('base64url')}`

function grantIdOf(secret: string): string | null {
  return /^([A-Za-z0-9_-]{20,40})\.[A-Za-z0-9_-]{40,60}$/.exec(secret)?.[1] ?? null
}

/* Metadata */

export function resourceMetadata(config: ChatGptConfig): object {
  return {
    resource: config.resource,
    authorization_servers: [config.issuer],
    scopes_supported: [CHATGPT_SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: 'Tenor Moonshot Lab',
  }
}

export function serverMetadata(config: ChatGptConfig): object {
  return {
    issuer: config.issuer,
    authorization_endpoint: `${config.issuer}${CHATGPT_PATHS.authorize}`,
    token_endpoint: `${config.issuer}${CHATGPT_PATHS.token}`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: [CHATGPT_SCOPE, OFFLINE_SCOPE],
  }
}

/* Authorization request */

/** What the consent page hands back to the server, which checks it again. */
const consentRequestSchema = z.strictObject({
  challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  state: z.string().max(2000).optional(),
})
type ConsentRequest = z.output<typeof consentRequestSchema>

export type AuthorizationOutcome =
  /** The sender is not proven to be ChatGPT, so nothing may be sent to its redirect address. */
  { type: 'refused'; message: string } | { type: 'redirect'; url: string }

function redirectToChatGpt(
  config: ChatGptConfig,
  state: string | undefined,
  answer: Record<string, string>,
): string {
  const url = new URL(CHATGPT_CLIENT.redirectUri)
  for (const [key, value] of Object.entries(answer)) url.searchParams.set(key, value)
  if (state !== undefined) url.searchParams.set('state', state)
  url.searchParams.set('iss', config.issuer)
  return url.href
}

/** Checks the request of ChatGPT and leads to the consent page of the app. */
export function startAuthorization(
  config: ChatGptConfig,
  query: URLSearchParams,
): AuthorizationOutcome {
  if (query.get('client_id') !== CHATGPT_CLIENT.id) {
    return { type: 'refused', message: 'Unknown client_id. Only ChatGPT can connect.' }
  }
  if (query.get('redirect_uri') !== CHATGPT_CLIENT.redirectUri) {
    return { type: 'refused', message: 'Unknown redirect_uri.' }
  }
  const state = query.get('state') ?? undefined
  const fail = (error: string, description: string): AuthorizationOutcome => ({
    type: 'redirect',
    url: redirectToChatGpt(config, state?.slice(0, 2000), {
      error,
      error_description: description,
    }),
  })
  if (query.get('response_type') !== 'code') {
    return fail('unsupported_response_type', 'response_type must be code')
  }
  if (query.get('code_challenge_method') !== 'S256') {
    return fail('invalid_request', 'code_challenge_method must be S256')
  }
  const resource = query.get('resource')
  if (resource !== null && resource !== config.resource) {
    return fail('invalid_target', 'Unknown resource')
  }
  const request = consentRequestSchema.safeParse({
    challenge: query.get('code_challenge') ?? '',
    state,
  })
  if (!request.success) return fail('invalid_request', 'Invalid code_challenge or state')

  // One opaque value: the router of the app would turn a numeric state into a number.
  const encoded = Buffer.from(JSON.stringify(request.data)).toString('base64url')
  return { type: 'redirect', url: `${config.issuer}${CHATGPT_PATHS.consent}?request=${encoded}` }
}

function decodeConsentRequest(encoded: string): ConsentRequest | null {
  try {
    const parsed = consentRequestSchema.safeParse(
      JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')),
    )
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Stores the consent of a signed-in user. Returns where to send the browser, or null. */
export async function answerAuthorization(
  { grants, config, now }: OAuthContext,
  userId: string,
  encodedRequest: string,
  allow: boolean,
): Promise<string | null> {
  const request = decodeConsentRequest(encodedRequest)
  if (request === null) return null
  if (!allow) return redirectToChatGpt(config, request.state, { error: 'access_denied' })

  const id = randomBytes(18).toString('base64url')
  const code = newSecret(id)
  await grants.create({
    id,
    userId,
    createdAt: now().toISOString(),
    code: {
      hash: hashOf(code),
      challenge: request.challenge,
      expiresAt: new Date(now().getTime() + CODE_LIFETIME).toISOString(),
    },
    accessTokens: [],
  })
  return redirectToChatGpt(config, request.state, { code })
}

/* Tokens */

export type TokenAnswer = { status: 200 | 400 | 401; body: Record<string, unknown> }

const refuse = (error: string, description: string, status: 400 | 401 = 400): TokenAnswer => ({
  status,
  body: { error, error_description: description },
})

const tokenRequestSchema = z.object({
  grant_type: z.string(),
  client_id: z.string(),
  resource: z.string().optional(),
  code: z.string().max(200).optional(),
  code_verifier: z
    .string()
    .regex(/^[A-Za-z0-9._~-]{43,128}$/)
    .optional(),
  redirect_uri: z.string().optional(),
  refresh_token: z.string().max(200).optional(),
})

function issueTokens(grant: ChatGptGrant, now: Date): { next: ChatGptGrant; result: TokenAnswer } {
  const accessToken = newSecret(grant.id)
  const refreshToken = newSecret(grant.id)
  const at = now.toISOString()
  const after = (ms: number): string => new Date(now.getTime() + ms).toISOString()
  return {
    next: {
      ...grant,
      accessTokens: [
        { hash: hashOf(accessToken), expiresAt: after(ACCESS_LIFETIME) },
        ...grant.accessTokens.filter((token) => token.expiresAt > at),
      ].slice(0, MAX_ACCESS_TOKENS),
      refreshToken: { hash: hashOf(refreshToken), expiresAt: after(REFRESH_LIFETIME) },
      previousRefreshToken:
        grant.refreshToken === undefined
          ? undefined
          : { hash: grant.refreshToken.hash, replacedAt: at },
    },
    result: {
      status: 200,
      body: {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: ACCESS_LIFETIME / 1000,
        refresh_token: refreshToken,
        scope: CHATGPT_SCOPE,
      },
    },
  }
}

const revoke = (grant: ChatGptGrant, now: Date): ChatGptGrant => ({
  ...grant,
  accessTokens: [],
  revokedAt: now.toISOString(),
})

export async function exchangeToken(ctx: OAuthContext, body: unknown): Promise<TokenAnswer> {
  const parsed = tokenRequestSchema.safeParse(body)
  if (!parsed.success) return refuse('invalid_request', 'Missing or invalid parameters')
  const input = parsed.data
  if (input.client_id !== CHATGPT_CLIENT.id) return refuse('invalid_client', 'Unknown client', 401)
  if (input.resource !== undefined && input.resource !== ctx.config.resource) {
    return refuse('invalid_target', 'Unknown resource')
  }
  if (input.grant_type === 'authorization_code') return redeemCode(ctx, input)
  if (input.grant_type === 'refresh_token') return refreshTokens(ctx, input.refresh_token ?? '')
  return refuse('unsupported_grant_type', 'Use authorization_code or refresh_token')
}

async function redeemCode(
  { grants, now }: OAuthContext,
  input: z.output<typeof tokenRequestSchema>,
): Promise<TokenAnswer> {
  const invalid = refuse('invalid_grant', 'The code is invalid, used or expired')
  const { code = '', code_verifier: verifier } = input
  const grantId = grantIdOf(code)
  if (verifier === undefined) return refuse('invalid_request', 'code_verifier is missing')
  if (grantId === null || input.redirect_uri !== CHATGPT_CLIENT.redirectUri) return invalid
  const at = now()
  return grants.update(grantId, (grant) => {
    if (grant === null || grant.revokedAt !== undefined || !sameHash(grant.code.hash, hashOf(code)))
      return { result: invalid }
    // A code that comes twice was stolen: end the whole connection.
    if (grant.code.usedAt !== undefined) return { next: revoke(grant, at), result: invalid }
    if (
      grant.code.expiresAt <= at.toISOString() ||
      !sameHash(grant.code.challenge, hashOf(verifier))
    ) {
      return { result: invalid }
    }
    return issueTokens({ ...grant, code: { ...grant.code, usedAt: at.toISOString() } }, at)
  })
}

async function refreshTokens({ grants, now }: OAuthContext, token: string): Promise<TokenAnswer> {
  const invalid = refuse('invalid_grant', 'The refresh token is invalid or expired')
  const grantId = grantIdOf(token)
  if (grantId === null) return invalid
  const at = now()
  return grants.update(grantId, (grant) => {
    if (grant?.refreshToken === undefined || grant.revokedAt !== undefined) {
      return { result: invalid }
    }
    const hash = hashOf(token)
    if (sameHash(grant.refreshToken.hash, hash)) {
      if (grant.refreshToken.expiresAt <= at.toISOString()) return { result: invalid }
      return issueTokens(grant, at)
    }
    const previous = grant.previousRefreshToken
    if (previous === undefined || !sameHash(previous.hash, hash)) return { result: invalid }
    if (at.getTime() - Date.parse(previous.replacedAt) > REFRESH_RETRY_WINDOW) {
      return { next: revoke(grant, at), result: invalid }
    }
    const retried = issueTokens(grant, at)
    // Keep the window of the first use, so that retries cannot extend it.
    return { ...retried, next: { ...retried.next, previousRefreshToken: previous } }
  })
}

/** User id behind a valid access token, or null. Tokens exist for one resource and one scope. */
export async function verifyAccessToken(
  { grants, now }: OAuthContext,
  token: string,
): Promise<string | null> {
  const grantId = grantIdOf(token)
  if (grantId === null) return null
  const grant = await grants.get(grantId)
  if (grant === null || grant.revokedAt !== undefined) return null
  const hash = hashOf(token)
  const at = now().toISOString()
  const valid = grant.accessTokens.some((row) => row.expiresAt > at && sameHash(row.hash, hash))
  return valid ? grant.userId : null
}

/* Connection as the user sees it */

const isActive = (grant: ChatGptGrant, at: string): boolean =>
  grant.revokedAt === undefined &&
  grant.refreshToken !== undefined &&
  grant.refreshToken.expiresAt > at

export async function getConnection(
  { grants, now }: OAuthContext,
  userId: string,
): Promise<{ connectedAt: string | null }> {
  const at = now().toISOString()
  const active = (await grants.listByUser(userId)).filter((grant) => isActive(grant, at))
  return { connectedAt: active.map((grant) => grant.createdAt).sort()[0] ?? null }
}

/** Also ends connections whose code was not redeemed yet. */
export async function disconnect({ grants, now }: OAuthContext, userId: string): Promise<void> {
  const open = (await grants.listByUser(userId)).filter((grant) => grant.revokedAt === undefined)
  await Promise.all(
    open.map((grant) =>
      grants.update(grant.id, (current) => ({
        next: current === null ? undefined : revoke(current, now()),
        result: undefined,
      })),
    ),
  )
}
