export type TelegramMessageHit = {
  channelId: string
  channelTitle: string
  messageId: number
  text: string
  date: string
}

export type TelegramMessageRecord = TelegramMessageHit & {
  /** Firestore doc id: `${channelId}_${messageId}` */
  id: string
  channelQuery: string
  fetchedAt: string
  updatedAt: string
}
