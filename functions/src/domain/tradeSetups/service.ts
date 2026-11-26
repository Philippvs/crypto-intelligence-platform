import { randomUUID } from 'node:crypto'

import { ValiError } from 'valibot'

import {
  TRADE_SETUP_SCHEMA_HINT,
  assertTradeSetupGeometry,
  deriveCompleteness,
  parseTradeSetupInput,
  type SetupStatus,
  type TradeSetupDocument,
  type TradeSetupInput,
} from './schema'
import type { TradeSetupRepository } from './repository'

export type TradeSetupService = {
  listTradeSetups: (input: {
    asset?: string
    statuses?: SetupStatus[]
    limit?: number
  }) => Promise<TradeSetupDocument[]>
  saveTradeSetups: (rawSetups: unknown) => Promise<{ saved: TradeSetupDocument[] }>
}

function normalizeTargets(input: TradeSetupInput): number[] {
  return (input.targets ?? []).filter(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  )
}

function toHeadFields(
  input: TradeSetupInput,
  meta: { id: string; createdAt: string; updatedAt: string; revision: number },
): TradeSetupDocument {
  const stop =
    input.stop === null || input.stop === undefined ? undefined : input.stop
  const targets = normalizeTargets(input)
  const doc: TradeSetupDocument = {
    id: meta.id,
    asset: input.asset.trim().toUpperCase(),
    direction: input.direction,
    entryLow: input.entryLow,
    entryHigh: input.entryHigh,
    targets,
    confidence: input.confidence,
    completeness: deriveCompleteness({ stop, targets }),
    status: input.status ?? 'ACTIVE',
    sourceChannel: input.sourceChannel.trim(),
    sourceMessageIds: input.sourceMessageIds,
    sourceMessageAt: input.sourceMessageAt,
    analyzedAt: input.analyzedAt,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    revision: meta.revision,
    createdBy: 'grok_mcp',
  }
  if (stop !== undefined) doc.stop = stop
  if (input.timeframe !== undefined) doc.timeframe = input.timeframe
  if (input.note !== undefined) doc.note = input.note
  if (input.supersedesSetupId !== undefined) doc.supersedesSetupId = input.supersedesSetupId
  return doc
}

export function createTradeSetupService(deps: {
  repository: TradeSetupRepository
  now?: () => Date
  createId?: () => string
}): TradeSetupService {
  const now = deps.now ?? (() => new Date())
  const createId = deps.createId ?? (() => randomUUID())

  return {
    async listTradeSetups({ asset, statuses, limit }) {
      const capped = Math.min(Math.max(limit ?? 50, 1), 100)
      const defaultStatuses: SetupStatus[] =
        statuses !== undefined && statuses.length > 0
          ? statuses
          : ['ACTIVE', 'TRIGGERED']
      return deps.repository.list({
        asset: asset?.trim().toUpperCase(),
        statuses: defaultStatuses,
        limit: capped,
      })
    },

    async saveTradeSetups(rawSetups) {
      if (!Array.isArray(rawSetups)) {
        throw new Error(`Invalid trade setups payload: expected array. ${TRADE_SETUP_SCHEMA_HINT}`)
      }

      const saved: TradeSetupDocument[] = []
      const stamp = now().toISOString()

      for (const raw of rawSetups) {
        let input: TradeSetupInput
        try {
          input = parseTradeSetupInput(raw)
          assertTradeSetupGeometry(input)
        } catch (error) {
          if (error instanceof ValiError) {
            const details = error.issues.map((issue) => issue.message).join('; ')
            throw new Error(`Invalid trade setup: ${details}. ${TRADE_SETUP_SCHEMA_HINT}`)
          }
          throw error
        }

        const existingId = input.id
        const previous =
          existingId !== undefined ? await deps.repository.getById(existingId) : null

        if (existingId !== undefined && previous !== null) {
          const next = toHeadFields(input, {
            id: previous.id,
            createdAt: previous.createdAt,
            updatedAt: stamp,
            revision: previous.revision + 1,
          })
          saved.push(
            await deps.repository.updateWithRevision({
              next,
              previous,
              revisedAt: stamp,
            }),
          )
        } else {
          // Omit id → server UUID. Unknown client id → create with that id (Grok-friendly).
          const created = toHeadFields(input, {
            id: existingId ?? createId(),
            createdAt: stamp,
            updatedAt: stamp,
            revision: 1,
          })
          saved.push(await deps.repository.create(created))
        }
      }

      return { saved }
    },
  }
}
