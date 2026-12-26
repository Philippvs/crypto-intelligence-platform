import type * as React from 'react'
import { Alert, LinearProgress, Link, Typography } from '@mui/material'

import { scoreParts, type MoonshotCoin, type ScoreCriterion } from '../../data/moonshotSchemas'
import { CriterionList, Panel, PlainList, ScoreRow } from './moonshot.styles'
import {
  capReasonLabels,
  describeCriterion,
  describeExclusion,
  scorePartLabels,
} from './moonshotLabels'

const CODE_CRITERIA: readonly ScoreCriterion['id'][] = ['commits', 'contributors', 'releaseAge']

/** Why a value counts only half. */
const HalfReason: React.FunctionComponent<{ coin: MoonshotCoin; id: ScoreCriterion['id'] }> = ({
  coin,
  id,
}) => {
  const { fees30dUsd, holdersRevenue30dUsd = null, activeUsers30d } = coin.facts
  if (CODE_CRITERIA.includes(id)) {
    return coin.figures.development?.isFork === true
      ? 'Counts half: the code is a copy of another project.'
      : 'Counts half: GitHub does not name this project.'
  }
  const fact =
    id === 'users' ? activeUsers30d : id === 'holderIncome' ? holdersRevenue30dUsd : fees30dUsd
  return (
    <>
      Counts half: found by Grok
      {fact === null ? null : (
        <>
          {' '}
          (
          <Link href={fact.source} target="_blank" rel="noopener noreferrer">
            source
          </Link>
          )
        </>
      )}
      .
    </>
  )
}

/** Shows how the fixed formula came to its result. */
export const CoinScorePanel: React.FunctionComponent<{ coin: MoonshotCoin }> = ({ coin }) => {
  const { total, dataPercent, exclusions, isCapped, capReasons, parts } = coin.score
  return (
    <Panel aria-labelledby="score-title" sx={{ order: 3 }}>
      <Typography id="score-title" variant="h2">
        {total === null ? 'No score' : `Score: ${total} of 100`}
      </Typography>
      {exclusions.length > 0 ? (
        <Alert severity="error" sx={{ my: 1 }}>
          <PlainList>
            {exclusions.map((exclusion) => (
              <li key={exclusion}>{describeExclusion(exclusion, coin.segment)}</li>
            ))}
          </PlainList>
        </Alert>
      ) : null}
      {isCapped ? (
        <Alert severity="warning" sx={{ my: 1 }}>
          Limited to {total} points: {capReasons.map((reason) => capReasonLabels[reason]).join(' ')}
        </Alert>
      ) : null}
      <Typography variant="body2" color="text.secondary">
        Calculated from figures with a fixed formula. {dataPercent}% of the points could be checked;
        missing data adds nothing. The score is not a chance of profit.
      </Typography>
      <PlainList sx={{ pl: 0, mt: 1 }}>
        {scoreParts.map((part) => {
          const { points, maxPoints, criteria } = parts[part]
          return (
            <ScoreRow key={part}>
              <strong>{scorePartLabels[part]}</strong>
              <LinearProgress
                variant="determinate"
                value={(points / maxPoints) * 100}
                aria-hidden
              />
              <span className="points">
                {points}/{maxPoints}
              </span>
              <CriterionList>
                {criteria.map((criterion) => {
                  const { label, value } = describeCriterion(criterion)
                  return (
                    <li key={criterion.id}>
                      <span>{label}</span>
                      <span className="value">{value}</span>
                      <span className="value">
                        {criterion.points}/{criterion.maxPoints}
                      </span>
                      {criterion.isHalf ? (
                        <small>
                          <HalfReason coin={coin} id={criterion.id} />
                        </small>
                      ) : null}
                    </li>
                  )
                })}
              </CriterionList>
            </ScoreRow>
          )
        })}
      </PlainList>
    </Panel>
  )
}
