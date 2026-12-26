import { z } from 'zod'

import { COIN_MARKS, COIN_SEGMENTS, HOLDER_KINDS, REJECT_CODES } from './model'
import { DEFAULT_SEGMENT } from './segments'

const line = (max: number) => z.string().trim().min(1).max(max)
const url = line(500).describe('Full address, starting with https://')

const fact = (meaning: string) =>
  z
    .strictObject({
      value: z.number().min(0).max(1e12),
      source: url.describe(
        'Address of the page that shows exactly this figure, starting with https://',
      ),
    })
    .nullable()
    .describe(`${meaning}. null when no page shows it; never estimate`)

export const noInputSchema = z.strictObject({})

const segment = z
  .enum(COIN_SEGMENTS)
  .default(DEFAULT_SEGMENT)
  .describe(
    'Group of your search. SMALL_CAP: new coins with a market cap below 100 million USD. MID_CAP: from 100 million to below 1 billion USD. Use the same one in every call',
  )

export const listCoinsSchema = z.strictObject({ segment })

export const coinIdSchema = z.strictObject({
  coinId: line(120).describe('Id from a list of coins; never invent one'),
})

const tokenAddress = {
  chain: line(60).describe('For example base, solana or robinhood; other:<name> if not listed'),
  contractAddress: line(300).describe('Copied from the official site or a block explorer'),
}

export const saveCoinSchema = z.strictObject({
  segment,
  ...tokenAddress,
  otherAddresses: z
    .array(z.strictObject(tokenAddress))
    .max(8)
    .default([])
    .describe(
      'The same token on other chains, from the official site. Liquidity and usage count together',
    ),
  productUrl: url
    .nullable()
    .describe('Page on which people use the working product today; null if you found none'),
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
  holderLabels: z
    .array(
      z.strictObject({
        address: line(300),
        kind: z.enum(HOLDER_KINDS),
        source: url.describe('Page that names exactly this address and its purpose'),
      }),
    )
    .max(15)
    .default([])
    .describe(
      'Large holders that are no single seller. A documented vesting contract counts also when its tokens belong to the team or investors. Never a treasury, a wallet of the team or a guess; leave those out',
    ),
  facts: z
    .strictObject({
      fees30dUsd: fact('Fees that users paid in the last 30 days, in USD'),
      revenue30dUsd: fact('Part of the fees that the project or its holders kept, last 30 days'),
      activeUsers30d: fact('Real users in the last 30 days, without rewarded or automated ones'),
      holdersRevenue30dUsd: fact(
        'Money that token holders really received in the last 30 days, or that was spent on buybacks. No announcements, and no rewards in newly created tokens',
      ).default(null),
      maxSupply: fact(
        'Largest number of tokens that can ever exist, from the documentation of the project. Not the current supply. null also when there is no limit',
      ),
    })
    .describe(
      'Fees, revenue, users and holdersRevenue30dUsd are used only where the server finds no figure of its own, and count half. maxSupply can only lower the score',
    ),
})

export const finishSearchSchema = z.strictObject({
  segment,
  summary: line(3000).describe('What you searched, what you found and what stood out'),
  rejected: z
    .array(
      z.strictObject({
        code: z.enum(REJECT_CODES),
        reason: line(600).describe('What you saw, with figures'),
        url: url.describe('Page that proves the reason'),
        tokens: z
          .array(z.strictObject({ name: line(120), ...tokenAddress }))
          .min(1)
          .max(20),
      }),
    )
    .max(60)
    .describe(
      'Only candidates with a proven reason. TOO_LARGE needs a market cap of circulating tokens above the range of your group (100 million USD for SMALL_CAP, 1 billion USD for MID_CAP), not the value of all tokens. TOO_SMALL is only for MID_CAP: below 100 million USD. TOO_WEAK is only for coins that save_moonshot_coin refused as too weak. A source that failed is no reason: use openCandidates',
    ),
  sourcesFailed: z.array(line(400)).max(30).describe('Sources that did not answer'),
  openCandidates: z
    .array(
      z.strictObject({
        name: line(120),
        ...tokenAddress,
        reason: line(300).describe('Why it is interesting and why there is no decision yet'),
      }),
    )
    .max(40)
    .default([])
    .describe(
      'Interesting candidates that you neither saved nor rejected. The next search gets them back',
    ),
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
