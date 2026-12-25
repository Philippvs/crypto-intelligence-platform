export type MoonshotErrorCode =
  'VALIDATION' | 'NOT_FOUND' | 'CONFLICT' | 'INVALID_STATE' | 'FORBIDDEN'

/** Expected domain failure. The message is safe to show to Grok and to the user. */
export class MoonshotError extends Error {
  readonly code: MoonshotErrorCode

  constructor(code: MoonshotErrorCode, message: string) {
    super(message)
    this.name = 'MoonshotError'
    this.code = code
  }
}
