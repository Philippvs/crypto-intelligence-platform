import { getFirestore } from 'firebase-admin/firestore'

import type { TelegramMessageRecord } from './types'

const COLLECTION = 'telegramMessages'

export type TelegramMessageRepository = {
  upsertMany: (messages: TelegramMessageRecord[]) => Promise<TelegramMessageRecord[]>
  listByChannel: (input: {
    channelId: string
    limit: number
  }) => Promise<TelegramMessageRecord[]>
}

export function createTelegramMessageRepository(): TelegramMessageRepository {
  const db = getFirestore()

  return {
    async upsertMany(messages) {
      if (messages.length === 0) return []
      const batch = db.batch()
      for (const message of messages) {
        batch.set(db.collection(COLLECTION).doc(message.id), message, { merge: true })
      }
      await batch.commit()
      return messages
    },

    async listByChannel({ channelId, limit }) {
      const snapshot = await db.collection(COLLECTION).where('channelId', '==', channelId).get()

      return snapshot.docs
        .map((doc) => doc.data() as TelegramMessageRecord)
        .sort((a, b) => b.date.localeCompare(a.date) || b.messageId - a.messageId)
        .slice(0, limit)
    },
  }
}

export function telegramMessageDocId(channelId: string, messageId: number): string {
  return `${channelId}_${messageId}`
}
