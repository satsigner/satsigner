import { createElement } from 'react'
import { Dimensions, StyleSheet } from 'react-native'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import SSFullscreenImageViewer from '@/components/SSFullscreenImageViewer'
import { required } from '@/tests/utils/required'

type TapEvent = { x: number; y: number }

const mockTapHandlers = new Map<number, (event: TapEvent) => void>()

jest.mock<Record<string, unknown>>('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) =>
    fn(...args)
}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => {
  const { useRef } = jest.requireActual<typeof import('react')>('react')
  function useSharedValue(initial: unknown) {
    return useRef({
      set(next: unknown) {
        this.value = next
      },
      value: initial
    }).current
  }
  return {
    Extrapolation: { CLAMP: 'clamp' },
    __esModule: true,
    createAnimatedComponent: (component: unknown) => component,
    default: {
      View: 'AnimatedView',
      createAnimatedComponent: (component: unknown) => component
    },
    interpolate: () => 1,
    useAnimatedStyle: (getStyle: () => unknown) => getStyle(),
    useDerivedValue: (getValue: () => unknown) => ({ value: getValue() }),
    useSharedValue,
    withSpring: (value: number) => value,
    withTiming: (value: number) => value
  }
})
jest.mock<Record<string, unknown>>('react-native-gesture-handler', () => {
  function createGesture() {
    const config = { taps: 0 }
    const gesture: Record<string, (value: never) => unknown> = {
      maxDistance: () => gesture,
      maxPointers: () => gesture,
      minDistance: () => gesture,
      numberOfTaps: (taps: number) => {
        config.taps = taps
        return gesture
      },
      onEnd: (handler: (event: TapEvent) => void) => {
        mockTapHandlers.set(config.taps, handler)
        return gesture
      },
      onStart: () => gesture,
      onUpdate: () => gesture
    }
    return gesture
  }
  return {
    Gesture: {
      Exclusive: () => null,
      Pan: createGesture,
      Pinch: createGesture,
      Race: () => null,
      Simultaneous: () => null,
      Tap: createGesture
    },
    GestureDetector: ({ children }: { children: unknown }) => children,
    GestureHandlerRootView: 'GestureHandlerRootView'
  }
})
jest.mock<Record<string, unknown>>('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 })
}))
jest.mock<Record<string, unknown>>('@/components/SSRemoteImage', () => ({
  __esModule: true,
  default: 'SSRemoteImage'
}))

const URI = 'https://example.com/wide.png'
const DOUBLE_TAP = 2

function openViewer() {
  const mounted: { tree: ReactTestRenderer | null } = { tree: null }
  act(() => {
    mounted.tree = create(
      createElement(SSFullscreenImageViewer, {
        onClose: jest.fn(),
        uri: URI,
        visible: true
      })
    )
  })
  return required(mounted.tree)
}

function getImageTransform(tree: ReactTestRenderer) {
  const image = tree.root.findByProps({ resizeMode: 'contain', uri: URI })
  return StyleSheet.flatten(required(image.parent).props.style).transform
}

describe('fullscreen image viewer', () => {
  it('keeps a wide image on screen after a double tap below it', () => {
    const { height, width } = Dimensions.get('window')
    const tree = openViewer()
    act(() => {
      tree.root
        .findByProps({ resizeMode: 'contain', uri: URI })
        .props.onLoad({ nativeEvent: { source: { height: 100, width: 800 } } })
    })

    act(() => {
      required(mockTapHandlers.get(DOUBLE_TAP))({
        x: width / 2,
        y: height - 1
      })
    })

    expect(getImageTransform(tree)).toMatchObject([
      { translateX: expect.closeTo(0) },
      { translateY: expect.closeTo(0) },
      { scale: 2.5 }
    ])
    act(() => tree.unmount())
  })
})
