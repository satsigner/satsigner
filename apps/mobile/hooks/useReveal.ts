import { createContext, use } from 'react'
import type { SharedValue } from 'react-native-reanimated'

type Reveal = {
  // Bumping the trigger replays the staggered reveal of every SSRevealItem.
  trigger: SharedValue<number>
  startIndex: number
}

export const RevealContext = createContext<Reveal | null>(null)

export function useReveal() {
  return use(RevealContext)
}
