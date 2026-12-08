import { createContext, use, useRef } from 'react'
import type { ReactNode } from 'react'

import { DEFAULT_TAB_SEGMENT } from '@/types/navigation/tabs'
import type { TabSegment } from '@/types/navigation/tabs'
import { tabSegmentIndex } from '@/utils/tabBarIndicator'
import { getTabSlideDirection } from '@/utils/tabSwipe'
import type { SlideDirection } from '@/utils/tabSwipe'

type TabTransitionState = {
  consumeLanding: () => boolean
  consumeSlideDirection: (segment: TabSegment) => SlideDirection
}

const TabTransitionContext = createContext<TabTransitionState | null>(null)

function createTabTransitionState(): TabTransitionState {
  const state = {
    activeIndex: tabSegmentIndex(DEFAULT_TAB_SEGMENT),
    hasLanded: false
  }
  return {
    consumeLanding: () => {
      if (state.hasLanded) {
        return false
      }
      state.hasLanded = true
      return true
    },
    consumeSlideDirection: (segment) => {
      const nextIndex = tabSegmentIndex(segment)
      const direction = getTabSlideDirection(state.activeIndex, nextIndex)
      state.activeIndex = nextIndex
      return direction
    }
  }
}

export function TabTransitionProvider({ children }: { children: ReactNode }) {
  const valueRef = useRef<TabTransitionState | null>(null)
  if (!valueRef.current) {
    valueRef.current = createTabTransitionState()
  }

  return (
    <TabTransitionContext.Provider value={valueRef.current}>
      {children}
    </TabTransitionContext.Provider>
  )
}

export function useTabTransition() {
  return use(TabTransitionContext)
}
