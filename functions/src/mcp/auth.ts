/**
 * Validates `Authorization: Bearer <token>` without logging the secret.
 */
export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (authorizationHeader === undefined) return null
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim())
  if (match === null) return null
  return match[1] ?? null
}

export function isAuthorizedBearer(
  authorizationHeader: string | undefined,
  expectedToken: string,
): boolean {
  if (expectedToken.length === 0) return false
  const provided = extractBearerToken(authorizationHeader)
  if (provided === null) return false
  return timingSafeEqualString(provided, expectedToken)
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let mismatch = 0
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return mismatch === 0
}
