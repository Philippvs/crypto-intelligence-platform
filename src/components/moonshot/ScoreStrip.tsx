import type * as React from 'react'

import type { MoonshotProject, ScoreFields } from '../../data/moonshotSchemas'
import { ScoreGrid } from './moonshot.styles'

export type ScoreStripProps = {
  scores: ScoreFields
  change?: MoonshotProject['scoreChange']
}

export const ScoreStrip: React.FunctionComponent<ScoreStripProps> = ({ scores, change }) => {
  const cells: ReadonlyArray<{ label: string; value?: number; change?: number }> = [
    { label: 'Investment', value: scores.investmentScore, change: change?.investment },
    { label: 'Trading', value: scores.tradingScore, change: change?.trading },
    { label: 'Risk', value: scores.riskScore, change: change?.risk },
    { label: 'Evidence', value: scores.evidenceConfidence },
  ]
  return (
    <ScoreGrid>
      {cells.map((cell) => (
        <div key={cell.label}>
          <dt>{cell.label}</dt>
          <dd>
            {cell.value ?? <small>No data</small>}
            {cell.change !== undefined && cell.change !== 0 ? (
              <small>
                {' '}
                {cell.change > 0 ? '+' : '−'}
                {Math.abs(cell.change)}
              </small>
            ) : null}
          </dd>
        </div>
      ))}
    </ScoreGrid>
  )
}
