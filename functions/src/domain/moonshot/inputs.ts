import { z } from 'zod'

import { COIN_MARKS } from './model'

const line = (max: number) => z.string().trim().min(1).max(max)
const url = line(500).describe('Full address, starting with https://')

const fact = (meaning: string) =>
  z
    .strictObject({
      value: z.number().min(0).max(1e12),
      source: url.describe('Page that shows exactly this figure'),
    })
    .nullable()
    .describe(`${meaning}. null when no page shows it; never estimate`)

export const noInputSchema = z.strictObject({})

export const coinIdSchema = z.strictObject({
  coinId: line(120).describe('Id from a list of coins; never invent one'),
})

export const saveCoinSchema = z.strictObject({
  chain: line(60).describe('For example base, solana or robinhood; other:<name> if not listed'),
  contractAddress: line(300).describe('Copied from the official site or a block explorer'),
  description: line(400).describe('What the project does, in one or two plain sentences'),
  thesis: line(1500).describe('Why it could grow a lot, with the facts that support it'),
  mainRisk: line(200).describe('The single biggest risk, in one short sentence'),
  links: z.strictObject({
    website: url.optional(),
    x: url.optional(),
    github: url.optional(),
    docs: url.optional(),
  }),
  sources: z
    .array(z.strictObject({ title: line(160), url }))
    .min(1)
    .max(15)
    .describe('Pages you opened and used'),
  facts: z
    .strictObject({
      fees30dUsd: fact('Fees that users paid in the last 30 days, in USD'),
      revenue30dUsd: fact('Part of the fees that the project or its holders kept, last 30 days'),
      activeUsers30d: fact('Real users in the last 30 days, without rewarded or automated ones'),
    })
    .describe('Used only where the server finds no figure of its own, and counted half'),
})

export const finishSearchSchema = z.strictObject({
  summary: line(1500).describe('What you searched, what you found and what stood out'),
  rejected: z
    .array(z.strictObject({ name: line(120), reason: line(300), url: url.optional() }))
    .max(30)
    .describe('Candidates you checked but did not save'),
  sourcesFailed: z.array(line(120)).max(20).describe('Sources that did not answer'),
})

export const markCoinSchema = coinIdSchema.extend({
  mark: z.enum(COIN_MARKS).describe('FAVORITE, HIDDEN or NONE'),
})

export const saveNoteSchema = coinIdSchema.extend({
  text: z.string().trim().max(20_000).describe('The complete new note; it replaces the old one'),
  baseVersion: z
    .number()
    .int()
    .min(0)
    .describe('note.version you read before, or 0 if there was no note'),
})
