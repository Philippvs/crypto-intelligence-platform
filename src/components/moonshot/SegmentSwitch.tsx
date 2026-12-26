import type * as React from 'react'
import { Box, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'

import { coinSegments, type CoinSegment } from '../../data/moonshotSchemas'
import { segmentLabels, segmentRanges } from './moonshotLabels'

export type SegmentSwitchProps = {
  segment: CoinSegment
  onChange: (segment: CoinSegment) => void
}

/** Everything below it belongs to the chosen group. */
export const SegmentSwitch: React.FunctionComponent<SegmentSwitchProps> = ({
  segment,
  onChange,
}) => (
  <Box sx={{ mb: 2 }}>
    <ToggleButtonGroup
      exclusive
      size="small"
      value={segment}
      onChange={(_event, next: CoinSegment | null) => {
        // Null: a click on the group that is already chosen.
        if (next !== null) onChange(next)
      }}
      aria-label="Size of the coins"
    >
      {coinSegments.map((id) => (
        <ToggleButton key={id} value={id}>
          {segmentLabels[id]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
      {segmentRanges[segment]}
    </Typography>
  </Box>
)
