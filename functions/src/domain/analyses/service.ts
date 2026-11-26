import { randomUUID } from 'node:crypto'

import { ValiError } from 'valibot'

import {
  ANALYSIS_SCHEMA_HINT,
  parseAnalysisInput,
  type AnalysisDocument,
  type AnalysisInput,
} from './schema'
import type { AnalysisRepository } from './repository'

export type AnalysisService = {
  listAnalyses: (input: { asset: string; limit?: number }) => Promise<AnalysisDocument[]>
  saveAnalysis: (raw: unknown) => Promise<AnalysisDocument>
}

export function createAnalysisService(deps: {
  repository: AnalysisRepository
  now?: () => Date
  createId?: () => string
}): AnalysisService {
  const now = deps.now ?? (() => new Date())
  const createId = deps.createId ?? (() => randomUUID())

  return {
    async listAnalyses({ asset, limit }) {
      const normalized = asset.trim().toUpperCase()
      if (normalized.length === 0) throw new Error('asset is required')
      const capped = Math.min(Math.max(limit ?? 10, 1), 50)
      return deps.repository.listByAsset(normalized, capped)
    },

    async saveAnalysis(raw) {
      let input: AnalysisInput
      try {
        input = parseAnalysisInput(raw)
      } catch (error) {
        if (error instanceof ValiError) {
          const details = error.issues.map((issue) => issue.message).join('; ')
          throw new Error(`Invalid analysis payload: ${details}. ${ANALYSIS_SCHEMA_HINT}`)
        }
        throw error
      }

      const createdAt = now().toISOString()
      const comparison =
        input.comparison === undefined || input.comparison === null
          ? (input.comparison ?? null)
          : {
              ...input.comparison,
              comparedAt: input.comparison.comparedAt ?? createdAt,
              previousAnalysisIds: input.comparison.previousAnalysisIds ?? [],
              priceZoneChanges: input.comparison.priceZoneChanges ?? [],
            }

      const document: AnalysisDocument = {
        ...input,
        asset: input.asset.trim().toUpperCase(),
        scenarios: input.scenarios ?? [],
        conditions: input.conditions ?? [],
        invalidationLevels: input.invalidationLevels ?? [],
        comparison,
        id: createId(),
        schemaVersion: 2,
        createdAt,
        createdBy: 'grok_mcp',
      }

      return deps.repository.create(document)
    },
  }
}
