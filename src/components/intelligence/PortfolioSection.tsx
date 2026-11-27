import type * as React from 'react'
import { Stack } from '@mui/material'

import { EmptyNote, Meta, SectionTitle, Surface } from './workspace.styles'

export const PortfolioSection: React.FunctionComponent = () => {
  return (
    <Surface>
      <SectionTitle>Portfolio decision support</SectionTitle>
      <Stack spacing={1.5}>
        <EmptyNote>
          Portfolio quantity, allocation, target allocation, open orders and exposure are
          unavailable until an exchange integration is connected.
        </EmptyNote>
        <Meta>
          Risk assessment and what-if simulation are prepared in the UI but not calculated without
          live holdings. Cetus never places or cancels orders.
        </Meta>
      </Stack>
    </Surface>
  )
}
