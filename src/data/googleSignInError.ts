import * as v from 'valibot'

const authErrorSchema = v.object({ code: v.string() })

const cancellationCodes: readonly string[] = [
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/user-cancelled',
]

/** Returns the message to show, or null when the user merely cancelled the popup. */
export function describeGoogleSignInError(error: unknown): string | null {
  const parsed = v.safeParse(authErrorSchema, error)
  if (parsed.success && cancellationCodes.includes(parsed.output.code)) {
    return null
  }
  if (parsed.success && parsed.output.code === 'auth/popup-blocked') {
    return 'Dein Browser hat das Google-Popup blockiert. Erlaube Popups für diese Seite und versuche es erneut.'
  }
  // New accounts are disabled in Firebase Auth, so only existing users get in.
  if (parsed.success && parsed.output.code === 'auth/admin-restricted-operation') {
    return 'Dieses Google-Konto hat keinen Zugang zu dieser App.'
  }
  return error instanceof Error ? error.message : 'Anmeldung fehlgeschlagen'
}
