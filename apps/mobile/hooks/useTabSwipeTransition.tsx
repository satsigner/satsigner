import { createContext, use, useState } from 'react'
import type { ReactNode } from 'react'

import { DEFAULT_TAB_SEGMENT } from '@/types/navigation/tabs'
import type { TabSegment } from '@/types/navigation/tabs'
import { tabSegmentIndex } from '@/utils/tabBarIndicator'
import { getTabSlideDirection } from '@/utils/tabSwipe'
import type { SlideDirection } from '@/utils/tabSwipe'

type TabSlidePayload = {
  direction: SlideDirection
  handOffTranslationX: number | null
}

type TabTransitionState = {
  consumeLanding: () => boolean
  consumeSlide: (segment: TabSegment) => TabSlidePayload
  recordSwipeHandOff: (translationX: number) => void
}

const TabTransitionContext = createContext<TabTransitionState | null>(null)

function createTabTransitionState(): TabTransitionState {
  const state: {
    activeIndex: number
    hasLanded: boolean
    pendingHandOffX: number | null
  } = {
    activeIndex: tabSegmentIndex(DEFAULT_TAB_SEGMENT),
    hasLanded: false,
    pendingHandOffX: null
  }
  return {
    consumeLanding: () => {
      if (state.hasLanded) {
        return false
      }
      state.hasLanded = true
      return true
    },
    consumeSlide: (segment) => {
      const nextIndex = tabSegmentIndex(segment)
      const direction = getTabSlideDirection(state.activeIndex, nextIndex)
      const handOffTranslationX = state.pendingHandOffX
      state.activeIndex = nextIndex
      state.pendingHandOffX = null
      return { direction, handOffTranslationX }
    },
    recordSwipeHandOff: (translationX) => {
      state.pendingHandOffX = translationX
    }
  }
}

export function TabTransitionProvider({ children }: { children: ReactNode }) {
  const [value] = useState(createTabTransitionState)

  return (
    <TabTransitionContext.Provider value={value}>
      {children}
    </TabTransitionContext.Provider>
  )
}

export function useTabTransition() {
  return use(TabTransitionContext)
}
