import type * as React from 'react'

import { formatPrice } from '../formatPrice'
import { buildSetupLadder } from './setupLadderLevels'
import { LadderLevelRow, LadderList } from './setups.styles'
import type { RankedSetup } from './setupRank'

export type SetupLadderProps = {
  setup: RankedSetup
}

/** Phone view of a setup: every price level in order, with the current price in between. */
export const SetupLadder: React.FunctionComponent<SetupLadderProps> = ({ setup }) => (
  <LadderList>
    {buildSetupLadder(setup, setup.spot).map((level) => (
      <LadderLevelRow key={`${level.kind}-${level.price}`} kind={level.kind}>
        <dt>{level.label}</dt>
        <dd>
          {formatPrice(level.price)}
          {level.priceHigh !== undefined && level.priceHigh !== level.price
            ? `–${formatPrice(level.priceHigh)}`
            : ''}
        </dd>
      </LadderLevelRow>
    ))}
  </LadderList>
)
