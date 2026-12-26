import { useMutation } from '@tanstack/react-query'
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth'

import { firebaseAuth } from '../firebase'

export function useGoogleSignIn() {
  return useMutation({
    mutationFn: async () => {
      const credential = await signInWithPopup(firebaseAuth, new GoogleAuthProvider())
      return credential.user
    },
  })
}
