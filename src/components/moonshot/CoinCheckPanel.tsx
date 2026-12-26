import type * as React from 'react'
import { Typography } from '@mui/material'

import type { MoonshotCoin } from '../../data/moonshotSchemas'
import {
  describeLimits,
  ratedCriteria,
  requirementsOf,
  type Rating,
  type Requirement,
} from './coinRating'
import { CheckColumns, CheckList, Panel } from './moonshot.styles'
import { describeCriterion } from './moonshotLabels'

const RATINGS: readonly Rating[] = ['good', 'fair', 'weak', 'unknown']
const groupTitles: Readonly<Record<Rating, string>> = {
  good: 'Speaks for it',
  fair: 'In between',
  weak: 'Speaks against it',
  unknown: 'No data',
}
const stateLabels: Readonly<Record<Requirement['state'], string>> = {
  met: 'Met',
  failed: 'Not met',
  unknown: 'Unknown',
}
const stateTones: Readonly<Record<Requirement['state'], Rating>> = {
  met: 'good',
  failed: 'weak',
  unknown: 'unknown',
}

/** Shows at a glance which values are good, which are not, and where the limits are. */
export const CoinCheckPanel: React.FunctionComponent<{ coin: MoonshotCoin }> = ({ coin }) => {
  const requirements = requirementsOf(coin)
  const met = requirements.filter(({ state }) => state === 'met').length
  const groups = ratedCriteria(coin)
  const counts = `${groups.good.length} good, ${groups.fair.length} fair, ${groups.weak.length} weak, ${groups.unknown.length} without data`
  return (
    <Panel aria-labelledby="check-title">
      <Typography id="check-title" variant="h2" sx={{ mb: 1.5 }}>
        Quick check
      </Typography>
      <CheckColumns>
        <div>
          <Typography id="check-values" variant="h3">
            Values: {counts}
          </Typography>
          {RATINGS.filter((rating) => groups[rating].length > 0).map((rating) => (
            <div key={rating}>
              <Typography id={`check-${rating}`} variant="body2" sx={{ mt: 1.5, fontWeight: 600 }}>
                {groupTitles[rating]}
              </Typography>
              <CheckList aria-labelledby={`check-${rating}`}>
                {groups[rating].map((criterion) => {
                  const { label, value } = describeCriterion(criterion)
                  return (
                    <li key={criterion.id} data-tone={rating}>
                      <span>{label}</span>
                      <span className="value">{value}</span>
                      <small>{describeLimits(criterion.id, coin.segment)}</small>
                    </li>
                  )
                })}
              </CheckList>
            </div>
          ))}
        </div>
        <div>
          <Typography id="check-requirements" variant="h3" sx={{ mb: 1.5 }}>
            {met} of {requirements.length} requirements met
          </Typography>
          <CheckList aria-labelledby="check-requirements">
            {requirements.map(({ id, label, value, state }) => (
              <li key={id} data-tone={stateTones[state]}>
                <span>{label}</span>
                <span className="value">{stateLabels[state]}</span>
                <small>{value}</small>
              </li>
            ))}
          </CheckList>
        </div>
      </CheckColumns>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
        The limits are rules of thumb and follow the scale of the score. Good values are not a
        chance of profit.
      </Typography>
    </Panel>
  )
}
