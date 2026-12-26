import { describe, expect, it } from 'vitest'

import { describeGoogleSignInError } from './googleSignInError'

describe('describeGoogleSignInError', () => {
  it.each(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'])(
    'treats %s as a cancellation without an error message',
    (code) => {
      expect(describeGoogleSignInError({ code })).toBeNull()
    },
  )

  it('explains a blocked popup', () => {
    expect(describeGoogleSignInError({ code: 'auth/popup-blocked' })).toBe(
      'Dein Browser hat das Google-Popup blockiert. Erlaube Popups für diese Seite und versuche es erneut.',
    )
  })

  it('tells strangers that they have no access', () => {
    expect(describeGoogleSignInError({ code: 'auth/admin-restricted-operation' })).toBe(
      'Dieses Google-Konto hat keinen Zugang zu dieser App.',
    )
  })

  it('shows the message of any other error', () => {
    expect(describeGoogleSignInError(new Error('network down'))).toBe('network down')
  })

  it('falls back to a generic message for unknown values', () => {
    expect(describeGoogleSignInError('boom')).toBe('Anmeldung fehlgeschlagen')
  })
})
