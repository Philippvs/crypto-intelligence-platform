import type * as React from 'react'
import { useRef, useState } from 'react'
import { Box } from '@mui/material'

import { RefreshHint } from './AppShell.styles'

const PULL_THRESHOLD_PX = 64
const MAX_PULL_PX = 96

export type PullToRefreshProps = {
  onRefresh: () => Promise<void>
  children: React.ReactNode
}

export const PullToRefresh: React.FunctionComponent<PullToRefreshProps> = ({
  onRefresh,
  children,
}) => {
  const startYRef = useRef<number | null>(null)
  const pullingRef = useRef(false)
  const [pullPx, setPullPx] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  const resetPull = (): void => {
    startYRef.current = null
    pullingRef.current = false
    setPullPx(0)
  }

  const runRefresh = async (): Promise<void> => {
    setRefreshing(true)
    setPullPx(PULL_THRESHOLD_PX)
    try {
      await onRefresh()
    } finally {
      setRefreshing(false)
      resetPull()
    }
  }

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        touchAction: 'pan-y',
      }}
      onTouchStart={(event) => {
        if (refreshing) return
        const scrollTop = window.scrollY || document.documentElement.scrollTop
        if (scrollTop > 0) return
        startYRef.current = event.touches[0]?.clientY ?? null
        pullingRef.current = true
      }}
      onTouchMove={(event) => {
        if (!pullingRef.current || startYRef.current === null || refreshing) return
        const currentY = event.touches[0]?.clientY
        if (currentY === undefined) return
        const delta = currentY - startYRef.current
        if (delta <= 0) {
          setPullPx(0)
          return
        }
        const damped = Math.min(MAX_PULL_PX, delta * 0.45)
        setPullPx(damped)
      }}
      onTouchEnd={() => {
        if (!pullingRef.current || refreshing) {
          resetPull()
          return
        }
        if (pullPx >= PULL_THRESHOLD_PX) {
          void runRefresh()
          return
        }
        resetPull()
      }}
      onTouchCancel={() => {
        if (!refreshing) resetPull()
      }}
    >
      <RefreshHint
        aria-live="polite"
        sx={{
          height: pullPx > 0 || refreshing ? Math.max(pullPx, refreshing ? 40 : 0) : 0,
          opacity: pullPx > 8 || refreshing ? 1 : 0,
        }}
      >
        {refreshing
          ? 'Refreshing…'
          : pullPx >= PULL_THRESHOLD_PX
            ? 'Release to refresh'
            : 'Pull to refresh'}
      </RefreshHint>
      {children}
    </Box>
  )
}
