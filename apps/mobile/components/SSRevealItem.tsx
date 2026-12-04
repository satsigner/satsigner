import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import Animated, {
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming
} from 'react-native-reanimated'

import { useReveal } from '@/hooks/useReveal'

const REVEAL_STAGGER_MS = 60
const REVEAL_DURATION_MS = 150
const REVEAL_SLIDE_UP = 24

type SSRevealItemProps = {
  children: ReactNode
  index: number
  style?: StyleProp<ViewStyle>
}

function SSRevealItem({ children, index, style }: SSRevealItemProps) {
  const reveal = useReveal()
  const shown = useSharedValue(reveal ? 0 : 1)
  const delay = ((reveal?.startIndex ?? 0) + index) * REVEAL_STAGGER_MS

  useAnimatedReaction(
    () => reveal?.trigger.get(),
    (current, previous) => {
      if (current === undefined || current === previous) {
        return
      }
      shown.set(0)
      shown.set(
        withDelay(delay, withTiming(1, { duration: REVEAL_DURATION_MS }))
      )
    }
  )

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [
      { translateY: interpolate(shown.get(), [0, 1], [REVEAL_SLIDE_UP, 0]) }
    ]
  }))

  return (
    <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
  )
}

export default SSRevealItem
