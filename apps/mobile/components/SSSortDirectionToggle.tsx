import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { Direction } from '@/types/logic/sort'

import { SSIconChevronDown, SSIconChevronUp } from './icons'
import SSPressable from './SSPressable'
import SSText from './SSText'

const LABELED_ARROW_HEIGHT = 5
const LABELED_ARROW_WIDTH = 14
const UNLABELED_ARROW_HEIGHT = 8
const UNLABELED_ARROW_WIDTH = 18

type SSSortDirectionToggleProps = {
  label?: string
  /** When false, label and arrow are muted (inactive sort field). */
  active?: boolean
  initialDirection?: Direction
  /** Controls the arrow when the sort direction is owned by the caller. */
  direction?: Direction
  onDirectionChanged(direction: Direction): void
}

function SSSortDirectionToggle({
  label,
  active = true,
  initialDirection = 'desc',
  direction: controlledDirection,
  onDirectionChanged
}: SSSortDirectionToggleProps) {
  const [localDirection, setLocalDirection] = useState(initialDirection)
  const direction = controlledDirection ?? localDirection

  function handleToggle() {
    const newDirection = direction === 'asc' ? 'desc' : 'asc'

    setLocalDirection(newDirection)
    onDirectionChanged(newDirection)
  }

  const arrow =
    direction === 'asc' ? (
      <SSIconChevronUp
        height={label ? LABELED_ARROW_HEIGHT : UNLABELED_ARROW_HEIGHT}
        width={label ? LABELED_ARROW_WIDTH : UNLABELED_ARROW_WIDTH}
      />
    ) : (
      <SSIconChevronDown
        height={label ? LABELED_ARROW_HEIGHT : UNLABELED_ARROW_HEIGHT}
        width={label ? LABELED_ARROW_WIDTH : UNLABELED_ARROW_WIDTH}
      />
    )

  if (!label) {
    return (
      <SSPressable
        style={[styles.unlabeledButton, !active && styles.muted]}
        activeOpacity={0.7}
        onPress={handleToggle}
      >
        {arrow}
      </SSPressable>
    )
  }

  return (
    <SSPressable
      style={[styles.buttonBase, !active && styles.muted]}
      activeOpacity={0.7}
      onPress={handleToggle}
    >
      <View style={styles.arrowContainerBase}>{arrow}</View>
      <SSText size="sm" color={active ? 'white' : 'muted'}>
        {label}
      </SSText>
    </SSPressable>
  )
}

const styles = StyleSheet.create({
  arrowContainerBase: {
    alignItems: 'center',
    justifyContent: 'center',
    width: LABELED_ARROW_WIDTH
  },
  buttonBase: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    opacity: 1
  },
  muted: {
    opacity: 0.4
  },
  unlabeledButton: {
    paddingVertical: 8
  }
})

export default SSSortDirectionToggle
