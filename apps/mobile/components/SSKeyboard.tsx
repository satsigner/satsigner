import * as Haptics from 'expo-haptics'
import { LinearGradient } from 'expo-linear-gradient'
import { useId, useState } from 'react'
import type { DimensionValue } from 'react-native'
import { StyleSheet, View } from 'react-native'
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'

import SSHStack from '@/layouts/SSHStack'
import { Colors, Sizes } from '@/styles'
import { hStack } from '@/styles/layout'
import type { HStackGap } from '@/styles/layout'
import { range, shuffle } from '@/utils/array'
import { randomNum } from '@/utils/crypto'

import { SSIconDelete, SSIconTrash } from './icons'
import SSPressable from './SSPressable'
import SSText from './SSText'

type SSKeyboardProps = {
  /** Flatter keys, for short screens. */
  compact?: boolean
  gap?: HStackGap
  items?: string[]
  nCols?: number
  onClear?: () => void
  onDelete?: () => void
  onPress?: (item: string) => void
  random?: boolean
  withClear?: boolean
  withDelete?: boolean
}

type SSKeyboardCellProps = {
  aspectRatio: number
  cellWidth: DimensionValue
  gap: HStackGap
  index: number
  item: string
  nCols: number
  onKeyPress: (item: string) => void
}

const KEY_CLEAR = 'CLEAR'
const KEY_DELETE = 'DEL'
const CONTROL_KEYS = new Set([KEY_CLEAR, KEY_DELETE])
const NUMERIC_PAD = [...range(10, 1).map((x) => x.toString()), '0']

const KEY_BORDER = Math.max(StyleSheet.hairlineWidth, 1)
const KEY_OUTER_RADIUS = Sizes.button.borderRadius + KEY_BORDER
const KEY_ASPECT_RATIO = 1.32 /** Width ÷ height; > 1 is wider than tall (less square than 1:1). */
const KEY_ASPECT_RATIO_COMPACT = 1.8
const KEY_LIGHT_GRADIENT_SPREAD = 0.34 /** Extends gradient past the key bounds so the transition is stretched on the thin border ring. */
const KEY_LIGHT_CENTER_X_HALF = 0.075 /** Half-width of gradient in x (narrow = reads as overhead, not side-lit). */
const KEY_LIGHT_CENTER_WOBBLE = 0.028 /** Tiny horizontal wobble per key so they are not identical (stays near center). */
const KEY_LIGHT_INTENSITY_DROP_PER_ROW = 0.16 /** Each full row of keys dims the border slightly (distance from “source”). */
const KEY_LIGHT_MIN_INTENSITY = 0.5
const KEY_LIGHT_ALPHAS = [0.11, 0.03, 0.08] as const
const KEY_PRESS_IN_MS = 140
const KEY_PRESS_OUT_MS = 80
const KEY_PRESS_GLOW_RADIUS =
  '75%' /** Glow reaches the key edges, centered so the tap lights the middle of the key. */
const KEY_PRESS_OVERLAY_OPACITY = 0.42 /** Peak opacity of the press highlight gradient wash. */

export default function SSKeyboard({
  compact = false,
  onClear,
  onDelete,
  onPress,
  gap = 'xs',
  items = NUMERIC_PAD,
  nCols = 3,
  withClear = true,
  withDelete = true,
  random = false
}: SSKeyboardProps) {
  const [shuffledItems] = useState(() => shuffle(items, randomNum))
  const pad = random ? [...shuffledItems] : [...items]
  const nRows = Math.ceil(pad.length / nCols)
  const cellWidth: DimensionValue = `${Math.floor(100 / nCols)}%`

  // 3-col pad: with clear → [CLEAR][last digit][DELETE] (matches common unlock layouts).
  // Without clear (e.g. first-launch set PIN) → [DELETE][last digit][empty] so backspace is visible on the left.
  if (nCols === 3) {
    const lastItem = pad.pop()
    if (withClear) {
      pad.push(KEY_CLEAR)
      pad.push(lastItem || '')
      pad.push(withDelete ? KEY_DELETE : '')
    } else {
      pad.push(withDelete ? KEY_DELETE : '')
      pad.push(lastItem || '')
      pad.push('')
    }
  } else {
    if (withClear) {
      pad.push(KEY_CLEAR)
    }
    if (withDelete) {
      pad.push(KEY_DELETE)
    }
  }

  function handleOnPress(item: string) {
    switch (item) {
      case KEY_DELETE: {
        if (onDelete) {
          onDelete()
        }
        break
      }
      case KEY_CLEAR: {
        if (onClear) {
          onClear()
        }
        break
      }
      default: {
        if (onPress) {
          onPress(item)
        }
      }
    }
  }

  return (
    <View>
      {range(nRows).map((i) => (
        <SSHStack key={i} style={styles.row}>
          {range(nCols).map((j) => {
            const idx = i * nCols + j
            if (idx >= pad.length) {
              return null
            }

            return (
              <SSKeyboardCell
                key={idx}
                aspectRatio={
                  compact ? KEY_ASPECT_RATIO_COMPACT : KEY_ASPECT_RATIO
                }
                cellWidth={cellWidth}
                gap={gap}
                index={idx}
                item={pad[idx]}
                nCols={nCols}
                onKeyPress={handleOnPress}
              />
            )
          })}
        </SSHStack>
      ))}
    </View>
  )
}

function SSKeyboardCell({
  aspectRatio,
  cellWidth,
  gap,
  index,
  item,
  nCols,
  onKeyPress
}: SSKeyboardCellProps) {
  const press = useSharedValue(0)
  const pressGlowId = `key-press-glow-${useId().replaceAll(':', '')}`

  const pressOverlayStyle = useAnimatedStyle(() => ({
    opacity: interpolate(press.value, [0, 1], [0, KEY_PRESS_OVERLAY_OPACITY])
  }))

  function handlePressIn() {
    Haptics.impactAsync(
      isControlKey
        ? Haptics.ImpactFeedbackStyle.Medium
        : Haptics.ImpactFeedbackStyle.Light
    )
    press.set(withTiming(1, { duration: KEY_PRESS_IN_MS }))
  }

  function handlePressOut() {
    press.set(withTiming(0, { duration: KEY_PRESS_OUT_MS }))
  }

  if (!item) {
    return <View style={{ padding: hStack['gap'][gap], width: cellWidth }} />
  }

  const borderLight = getKeyBorderLight(index, nCols)
  const isControlKey = CONTROL_KEYS.has(item)

  return (
    <View
      style={{
        padding: hStack['gap'][gap],
        width: cellWidth
      }}
    >
      <LinearGradient
        colors={borderLight.colors}
        end={borderLight.end}
        locations={borderLight.locations}
        start={borderLight.start}
        style={{
          aspectRatio,
          borderRadius: KEY_OUTER_RADIUS,
          overflow: 'hidden',
          padding: KEY_BORDER,
          width: '100%'
        }}
      >
        <View
          style={{
            backgroundColor: Colors.gray[900],
            borderRadius: Sizes.button.borderRadius,
            flex: 1,
            overflow: 'hidden'
          }}
        >
          <Animated.View
            pointerEvents="none"
            style={[styles.keyPressOverlay, pressOverlayStyle]}
          >
            <Svg style={StyleSheet.absoluteFill}>
              <Defs>
                <RadialGradient
                  id={pressGlowId}
                  cx="50%"
                  cy="50%"
                  r={KEY_PRESS_GLOW_RADIUS}
                >
                  <Stop
                    offset="0%"
                    stopColor={Colors.white}
                    stopOpacity={0.3}
                  />
                  <Stop
                    offset="55%"
                    stopColor={Colors.white}
                    stopOpacity={0.1}
                  />
                  <Stop
                    offset="100%"
                    stopColor={Colors.white}
                    stopOpacity={0}
                  />
                </RadialGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#${pressGlowId})`} />
            </Svg>
          </Animated.View>
          <SSPressable
            onPress={() => onKeyPress(item)}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            style={{
              alignItems: 'center',
              alignSelf: 'stretch',
              backgroundColor: 'transparent',
              flex: 1,
              height: '100%',
              justifyContent: 'center'
            }}
          >
            {!isControlKey && (
              <SSText size="2xl" weight="light">
                {item}
              </SSText>
            )}
            {item === KEY_CLEAR && (
              <SSIconTrash
                width={Sizes.text.fontSize['xl']}
                height={Sizes.text.fontSize['xl']}
                strokeWidth={1}
              />
            )}
            {item === KEY_DELETE && (
              <SSIconDelete
                stroke={Colors.gray[200]}
                width={Sizes.text.fontSize['2xl']}
                height={Sizes.text.fontSize['2xl']}
              />
            )}
          </SSPressable>
        </View>
      </LinearGradient>
    </View>
  )
}

function getKeyBorderLight(
  index: number,
  nCols: number
): {
  colors: [string, string, string]
  end: { x: number; y: number }
  locations: [number, number, number]
  start: { x: number; y: number }
} {
  const s = KEY_LIGHT_GRADIENT_SPREAD
  const rowBlock = Math.floor(index / nCols)
  const intensity = Math.max(
    KEY_LIGHT_MIN_INTENSITY,
    1 - rowBlock * KEY_LIGHT_INTENSITY_DROP_PER_ROW
  )
  const toLightColor = (alpha: number) =>
    `rgba(255,255,255,${Math.min(0.24, alpha * intensity).toFixed(3)})`
  const [startAlpha, midAlpha, endAlpha] = KEY_LIGHT_ALPHAS
  const colors: [string, string, string] = [
    toLightColor(startAlpha),
    toLightColor(midAlpha),
    toLightColor(endAlpha)
  ]

  const cx = 0.5 + Math.sin(index * 0.65) * KEY_LIGHT_CENTER_WOBBLE * 0.45

  return {
    colors,
    end: { x: cx + KEY_LIGHT_CENTER_X_HALF, y: 1 + s * 0.42 },
    locations: [0, 0.46, 1],
    start: { x: cx - KEY_LIGHT_CENTER_X_HALF, y: -s * 0.42 }
  }
}

const styles = StyleSheet.create({
  keyPressOverlay: {
    inset: 0,
    position: 'absolute'
  },
  row: {
    alignSelf: 'center',
    flexWrap: 'wrap',
    gap: 0,
    justifyContent: 'space-between'
  }
})
