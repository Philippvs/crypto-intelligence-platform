import { z } from 'zod'

import { COIN_MARKS } from './model'

const line = (max: number) => z.string().trim().min(1).max(max)
const url = line(500).describe('Full address, starting with https://')

const rating = (question: string) =>
  z
    .strictObject({
      points: z
        .number()
        .int()
        .min(0)
        .max(20)
        .nullable()
        .describe('0 to 20, or null without evidence'),
      reason: line(400),
    })
    .describe(question)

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
  score: z.strictObject({
    product: rating('Does a working product exist, and is it better than others?'),
    adoption: rating('Real usage: users, fees, volume. Paid or rewarded activity does not count'),
    team: rating('Known people with a track record, serious investors'),
    tokenomics: rating('Supply, unlocks, holder concentration, use of the token'),
    upside: rating('Room to grow from the current valuation'),
  }),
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
