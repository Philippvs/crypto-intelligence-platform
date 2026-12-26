import { useMutation } from '@tanstack/react-query'
import { signInWithEmailAndPassword } from 'firebase/auth'

import { firebaseAuth } from '../firebase'

export type DemoSignInInput = {
  email: string
  password: string
}

/** Password login for the seeded emulator account; production uses Google. */
export function useDemoSignIn() {
  return useMutation({
    mutationFn: async ({ email, password }: DemoSignInInput) => {
      const credential = await signInWithEmailAndPassword(firebaseAuth, email, password)
      return credential.user
    },
  })
}
