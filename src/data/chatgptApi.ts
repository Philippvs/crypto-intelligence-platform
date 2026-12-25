import { httpsCallable } from 'firebase/functions'
import * as v from 'valibot'

import { firebaseFunctions } from '../firebase'

const answerSchema = v.object({
  // The server only knows this one target. Checked again, because the browser will open it.
  redirectTo: v.pipe(v.string(), v.startsWith('https://chatgpt.com/')),
})

const connectionSchema = v.object({ connectedAt: v.nullable(v.string()) })

async function call(name: string, input: object = {}): Promise<unknown> {
  const result = await httpsCallable<object, unknown>(firebaseFunctions, name)(input)
  return result.data
}

export type ChatGptAnswer = { request: string; allow: boolean }

/** Returns the address in ChatGPT that finishes the connection. */
export async function answerChatGptConnection(input: ChatGptAnswer): Promise<string> {
  return v.parse(answerSchema, await call('answerChatGptConnection', input)).redirectTo
}

/** Time of the oldest active connection, or null. */
export async function getChatGptConnection(): Promise<string | null> {
  return v.parse(connectionSchema, await call('getChatGptConnection')).connectedAt
}

export async function disconnectChatGpt(): Promise<void> {
  await call('disconnectChatGpt')
}
