import { defineSecret } from 'firebase-functions/params'

/** Holds "none" while there is no key; deploying needs the secret to exist. */
export const githubToken = defineSecret('GITHUB_TOKEN')
