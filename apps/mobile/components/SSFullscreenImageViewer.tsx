import * as Haptics from 'expo-haptics'
import { useState } from 'react'
import { Modal, StyleSheet, View, useWindowDimensions } from 'react-native'
import type { ImageLoadEvent } from 'react-native'
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView
} from 'react-native-gesture-handler'
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import SSRemoteImage from '@/components/SSRemoteImage'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import { Colors, Layout } from '@/styles'
import { clampImageTranslation, getAspectRatio } from '@/utils/imageZoom'
import { clamp } from '@/utils/worklet'

import SSPressable from './SSPressable'

const OVERLAY_PILL_BG = 'rgba(0,0,0,0.6)'
const OVERLAY_PILL_BORDER = 'rgba(255,255,255,0.16)'
const DOT_INACTIVE_BG = 'rgba(255,255,255,0.35)'

const MIN_SCALE = 1
const MAX_SCALE = 5
const PINCH_MIN_SCALE = 0.75
const PINCH_MAX_SCALE = MAX_SCALE * 1.15
const DOUBLE_TAP_SCALE = 2.5
const ZOOM_EPSILON = 1.02
const PAN_DIRECTION_THRESHOLD = 8
const DISMISS_DRAG_THRESHOLD = 100
const DISMISS_VELOCITY_Y = 500
const CHROME_FADE_MS = 180
const SWIPE_DISTANCE_THRESHOLD = 60
const SWIPE_VELOCITY_X = 450

const SPRING_CONFIG = {
  damping: 22,
  mass: 0.8,
  stiffness: 260
}

type SSFullscreenImageViewerContentProps = {
  initialIndex: number
  onClose: () => void
  uris: string[]
}

function SSFullscreenImageViewerContent({
  initialIndex,
  onClose,
  uris
}: SSFullscreenImageViewerContentProps) {
  const insets = useSafeAreaInsets()
  const { height: windowHeight, width: windowWidth } = useWindowDimensions()
  const windowHeightSV = useDerivedValue(() => windowHeight)
  const windowWidthSV = useDerivedValue(() => windowWidth)

  const [currentIndex, setCurrentIndex] = useState(
    Math.min(Math.max(initialIndex, 0), Math.max(uris.length - 1, 0))
  )
  const [chromeVisible, setChromeVisible] = useState(true)
  const [zoomed, setZoomed] = useState(false)
  const [aspectRatios, setAspectRatios] = useState<
    Record<string, number | undefined>
  >({})

  const uriCount = uris.length
  const hasMultiple = uriCount > 1
  const currentUri = uris[currentIndex] ?? uris[0] ?? ''

  const scale = useSharedValue(MIN_SCALE)
  const savedScale = useSharedValue(MIN_SCALE)
  const translateX = useSharedValue(0)
  const translateY = useSharedValue(0)
  const savedTranslateX = useSharedValue(0)
  const savedTranslateY = useSharedValue(0)
  const pinchFocalX = useSharedValue(0)
  const pinchFocalY = useSharedValue(0)
  const dismissY = useSharedValue(0)
  const swipeX = useSharedValue(0)
  const panMode = useSharedValue<'none' | 'zoom' | 'dismiss' | 'swipe'>('none')
  const chromeOpacity = useSharedValue(1)

  const currentIndexSV = useDerivedValue(() => currentIndex)
  const uriCountSV = useDerivedValue(() => uriCount)
  const aspectRatioSV = useDerivedValue(() => aspectRatios[currentUri])

  function handleImageLoad({ nativeEvent }: ImageLoadEvent) {
    const aspectRatio = getAspectRatio(nativeEvent.source)
    setAspectRatios((current) => ({ ...current, [currentUri]: aspectRatio }))
  }

  function syncZoomed(isZoomed: boolean) {
    setZoomed(isZoomed)
  }

  function triggerZoomHaptic() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }

  function toggleChrome() {
    const nextVisible = !chromeVisible
    setChromeVisible(nextVisible)
    chromeOpacity.set(
      withTiming(nextVisible ? 1 : 0, { duration: CHROME_FADE_MS })
    )
  }

  function goToIndex(nextIndex: number) {
    const clamped = Math.min(Math.max(nextIndex, 0), uriCount - 1)
    if (clamped === currentIndex) {
      return
    }
    void Haptics.selectionAsync()
    setCurrentIndex(clamped)
    setZoomed(false)
    scale.value = MIN_SCALE
    savedScale.value = MIN_SCALE
    translateX.value = 0
    translateY.value = 0
    savedTranslateX.value = 0
    savedTranslateY.value = 0
    swipeX.value = 0
  }

  function resetTransformWorklet() {
    'worklet'
    scale.value = withSpring(MIN_SCALE, SPRING_CONFIG)
    savedScale.value = MIN_SCALE
    translateX.value = withSpring(0, SPRING_CONFIG)
    translateY.value = withSpring(0, SPRING_CONFIG)
    savedTranslateX.value = 0
    savedTranslateY.value = 0
    scheduleOnRN(syncZoomed, false)
  }

  function clampTranslationWorklet(
    nextX: number,
    nextY: number,
    forScale: number
  ) {
    'worklet'
    return clampImageTranslation({
      aspectRatio: aspectRatioSV.value,
      scale: forScale,
      stage: { height: windowHeightSV.value, width: windowWidthSV.value },
      x: nextX,
      y: nextY
    })
  }

  const pinch = Gesture.Pinch()
    .onStart((e) => {
      savedScale.value = scale.value
      savedTranslateX.value = translateX.value
      savedTranslateY.value = translateY.value
      pinchFocalX.value = e.focalX - windowWidthSV.value / 2
      pinchFocalY.value = e.focalY - windowHeightSV.value / 2
    })
    .onUpdate((e) => {
      const nextScale = clamp(
        savedScale.value * e.scale,
        PINCH_MIN_SCALE,
        PINCH_MAX_SCALE
      )
      const scaleRatio = nextScale / savedScale.value
      const focalDeltaX = pinchFocalX.value * (1 - scaleRatio)
      const focalDeltaY = pinchFocalY.value * (1 - scaleRatio)
      scale.value = nextScale
      translateX.value = savedTranslateX.value * scaleRatio + focalDeltaX
      translateY.value = savedTranslateY.value * scaleRatio + focalDeltaY
    })
    .onEnd(() => {
      if (scale.value <= ZOOM_EPSILON) {
        resetTransformWorklet()
        return
      }
      const clampedScale = clamp(scale.value, MIN_SCALE, MAX_SCALE)
      const clamped = clampTranslationWorklet(
        translateX.value,
        translateY.value,
        clampedScale
      )
      scale.value = withSpring(clampedScale, SPRING_CONFIG)
      savedScale.value = clampedScale
      translateX.value = withSpring(clamped.x, SPRING_CONFIG)
      translateY.value = withSpring(clamped.y, SPRING_CONFIG)
      savedTranslateX.value = clamped.x
      savedTranslateY.value = clamped.y
      scheduleOnRN(syncZoomed, clampedScale > ZOOM_EPSILON)
    })

  const pan = Gesture.Pan()
    .maxPointers(1)
    .minDistance(4)
    .onStart(() => {
      panMode.value = savedScale.value > ZOOM_EPSILON ? 'zoom' : 'none'
    })
    .onUpdate((e) => {
      if (panMode.value === 'zoom') {
        const clamped = clampTranslationWorklet(
          savedTranslateX.value + e.translationX,
          savedTranslateY.value + e.translationY,
          savedScale.value
        )
        translateX.value = clamped.x
        translateY.value = clamped.y
        return
      }

      if (panMode.value === 'none') {
        const absX = Math.abs(e.translationX)
        const absY = Math.abs(e.translationY)
        if (
          uriCountSV.value > 1 &&
          absX > absY &&
          absX > PAN_DIRECTION_THRESHOLD
        ) {
          panMode.value = 'swipe'
        } else if (absY > PAN_DIRECTION_THRESHOLD) {
          panMode.value = 'dismiss'
        }
      }

      if (panMode.value === 'swipe') {
        swipeX.value = e.translationX
      } else if (panMode.value === 'dismiss') {
        dismissY.value = e.translationY
      }
    })
    .onEnd((e) => {
      if (panMode.value === 'zoom') {
        const clamped = clampTranslationWorklet(
          translateX.value,
          translateY.value,
          savedScale.value
        )
        translateX.value = withSpring(clamped.x, SPRING_CONFIG)
        translateY.value = withSpring(clamped.y, SPRING_CONFIG)
        savedTranslateX.value = clamped.x
        savedTranslateY.value = clamped.y
        return
      }

      if (panMode.value === 'swipe') {
        const idx = currentIndexSV.value
        const count = uriCountSV.value
        const goNext =
          (e.translationX < -SWIPE_DISTANCE_THRESHOLD ||
            e.velocityX < -SWIPE_VELOCITY_X) &&
          idx < count - 1
        const goPrev =
          (e.translationX > SWIPE_DISTANCE_THRESHOLD ||
            e.velocityX > SWIPE_VELOCITY_X) &&
          idx > 0
        if (goNext) {
          scheduleOnRN(goToIndex, idx + 1)
          return
        }
        if (goPrev) {
          scheduleOnRN(goToIndex, idx - 1)
          return
        }
        swipeX.value = withSpring(0, SPRING_CONFIG)
        return
      }

      if (panMode.value === 'dismiss') {
        const shouldDismiss =
          Math.abs(dismissY.value) > DISMISS_DRAG_THRESHOLD ||
          Math.abs(e.velocityY) > DISMISS_VELOCITY_Y
        if (shouldDismiss) {
          const direction = dismissY.value >= 0 ? 1 : -1
          const h = windowHeightSV.value
          dismissY.value = withTiming(
            direction * h,
            { duration: 200 },
            (finished) => {
              if (finished) {
                scheduleOnRN(onClose)
              }
            }
          )
        } else {
          dismissY.value = withSpring(0, SPRING_CONFIG)
        }
      }
    })

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDistance(16)
    .onEnd((e) => {
      scheduleOnRN(triggerZoomHaptic)
      if (savedScale.value > ZOOM_EPSILON) {
        resetTransformWorklet()
        return
      }
      const tapOffsetX = e.x - windowWidthSV.value / 2
      const tapOffsetY = e.y - windowHeightSV.value / 2
      const targetX = -tapOffsetX * (DOUBLE_TAP_SCALE - 1)
      const targetY = -tapOffsetY * (DOUBLE_TAP_SCALE - 1)
      const clamped = clampTranslationWorklet(
        targetX,
        targetY,
        DOUBLE_TAP_SCALE
      )
      scale.value = withSpring(DOUBLE_TAP_SCALE, SPRING_CONFIG)
      savedScale.value = DOUBLE_TAP_SCALE
      translateX.value = withSpring(clamped.x, SPRING_CONFIG)
      translateY.value = withSpring(clamped.y, SPRING_CONFIG)
      savedTranslateX.value = clamped.x
      savedTranslateY.value = clamped.y
      scheduleOnRN(syncZoomed, true)
    })

  const singleTap = Gesture.Tap()
    .numberOfTaps(1)
    .maxDistance(12)
    .onEnd(() => {
      scheduleOnRN(toggleChrome)
    })

  const tapGesture = Gesture.Exclusive(doubleTap, singleTap)
  const gesture = Gesture.Race(Gesture.Simultaneous(pinch, pan), tapGesture)

  const animatedImageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value + swipeX.value },
      { translateY: translateY.value },
      { scale: scale.value }
    ]
  }))

  const sheetStyle = useAnimatedStyle(() => {
    const h = windowHeightSV.value
    const dragDistance = Math.abs(dismissY.value)
    return {
      opacity: interpolate(
        dragDistance,
        [0, h * 0.4],
        [1, 0.25],
        Extrapolation.CLAMP
      ),
      transform: [{ translateY: dismissY.value }]
    }
  })

  const chromeStyle = useAnimatedStyle(() => ({
    opacity: chromeOpacity.value
  }))

  return (
    <GestureHandlerRootView style={styles.fullscreenRoot}>
      <Animated.View style={[styles.fullscreenSheet, sheetStyle]}>
        <GestureDetector gesture={gesture}>
          <View style={styles.gestureStage}>
            <Animated.View
              style={[styles.fullscreenImageWrap, animatedImageStyle]}
            >
              <SSRemoteImage
                key={currentUri}
                uri={currentUri}
                onLoad={handleImageLoad}
                style={styles.fullscreenImage}
                resizeMode="contain"
              />
            </Animated.View>
          </View>
        </GestureDetector>
        <Animated.View
          style={[
            styles.fullscreenHeader,
            chromeStyle,
            {
              paddingLeft: insets.left + 16,
              paddingRight: insets.right + 12,
              paddingTop: insets.top + 8
            }
          ]}
          pointerEvents={chromeVisible ? 'box-none' : 'none'}
        >
          <SSHStack gap="sm" style={styles.headerMeta}>
            {hasMultiple ? (
              <SSHStack gap="none" style={styles.counterPill}>
                <SSText size="xs" weight="medium">
                  {currentIndex + 1} / {uriCount}
                </SSText>
              </SSHStack>
            ) : null}
            {zoomed ? (
              <SSPressable
                style={styles.counterPill}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
                  scale.set(withSpring(MIN_SCALE, SPRING_CONFIG))
                  savedScale.set(MIN_SCALE)
                  translateX.set(withSpring(0, SPRING_CONFIG))
                  translateY.set(withSpring(0, SPRING_CONFIG))
                  savedTranslateX.set(0)
                  savedTranslateY.set(0)
                  setZoomed(false)
                }}
              >
                <SSText size="xs" color="muted">
                  1x
                </SSText>
              </SSPressable>
            ) : null}
          </SSHStack>
          <SSPressable
            accessibilityLabel={t('common.close')}
            accessibilityRole="button"
            style={styles.closeButton}
            onPress={onClose}
            hitSlop={12}
          >
            <SSText size="md" center>
              ✕
            </SSText>
          </SSPressable>
        </Animated.View>
        {hasMultiple ? (
          <Animated.View
            style={[
              styles.dotsBar,
              chromeStyle,
              { paddingBottom: insets.bottom + 16 }
            ]}
            pointerEvents={chromeVisible ? 'box-none' : 'none'}
          >
            {uris.map((itemUri, index) => (
              <SSPressable
                key={`${itemUri}-${index}`}
                hitSlop={8}
                onPress={() => goToIndex(index)}
                style={[styles.dot, index === currentIndex && styles.dotActive]}
              />
            ))}
          </Animated.View>
        ) : null}
      </Animated.View>
    </GestureHandlerRootView>
  )
}

function getGalleryUris(uri: string | null, uris: string[] | undefined) {
  if (uris && uris.length > 0) {
    return uris
  }
  return uri ? [uri] : []
}

type SSFullscreenImageViewerProps = {
  initialIndex?: number
  onClose: () => void
  uri: string | null
  uris?: string[]
  visible: boolean
}

export default function SSFullscreenImageViewer({
  initialIndex = 0,
  onClose,
  uri,
  uris,
  visible
}: SSFullscreenImageViewerProps) {
  const galleryUris = getGalleryUris(uri, uris)
  const resolvedIndex =
    uris && uris.length > 0 && uri
      ? Math.max(uris.indexOf(uri), 0)
      : initialIndex

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      {galleryUris.length > 0 ? (
        <SSFullscreenImageViewerContent
          initialIndex={resolvedIndex}
          onClose={onClose}
          uris={galleryUris}
        />
      ) : null}
    </Modal>
  )
}

const styles = StyleSheet.create({
  closeButton: {
    alignItems: 'center',
    backgroundColor: OVERLAY_PILL_BG,
    borderColor: OVERLAY_PILL_BORDER,
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40
  },
  counterPill: {
    backgroundColor: OVERLAY_PILL_BG,
    borderColor: OVERLAY_PILL_BORDER,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    width: 'auto'
  },
  dot: {
    backgroundColor: DOT_INACTIVE_BG,
    borderRadius: 4,
    height: 6,
    width: 6
  },
  dotActive: {
    backgroundColor: Colors.white,
    width: 16
  },
  dotsBar: {
    alignItems: 'center',
    bottom: 0,
    flexDirection: 'row',
    gap: Layout.hStack.gap.sm,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0
  },
  fullscreenHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  fullscreenImage: {
    flex: 1,
    width: '100%'
  },
  fullscreenImageWrap: {
    flex: 1,
    width: '100%'
  },
  fullscreenRoot: {
    backgroundColor: Colors.black,
    flex: 1
  },
  fullscreenSheet: {
    backgroundColor: Colors.black,
    flex: 1
  },
  gestureStage: {
    flex: 1,
    overflow: 'hidden'
  },
  headerMeta: {
    alignItems: 'center',
    width: 'auto'
  }
})
