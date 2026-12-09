import { useFocusEffect, useRouter } from 'expo-router'
import type { Href } from 'expo-router'
import { useCallback, useContext, useState } from 'react'
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import SSConverterDashboard from '@/components/dashboard/SSConverterDashboard'
import SSExplorerDashboard from '@/components/dashboard/SSExplorerDashboard'
import SSSignerDashboard from '@/components/dashboard/SSSignerDashboard'
import SSButton from '@/components/SSButton'
import SSRevealItem from '@/components/SSRevealItem'
import SSText from '@/components/SSText'
import { navMenuGroups } from '@/constants/navItems'
import { useConverterDashboardData } from '@/hooks/useConverterDashboardData'
import {
  useExplorerDashboardData,
  useExplorerNetworkSelection
} from '@/hooks/useExplorerDashboardData'
import { RevealContext } from '@/hooks/useReveal'
import { useSignerDashboardData } from '@/hooks/useSignerDashboardData'
import { TabBarIndicatorContext } from '@/hooks/useTabBarButtonAnimation'
import { TAB_INDICATOR_SPRING } from '@/hooks/useTabBarIndicator'
import { useTabSegment } from '@/hooks/useTabSegment'
import { useTabTransition } from '@/hooks/useTabSwipeTransition'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { useSettingsStore } from '@/store/settings'
import { Colors } from '@/styles'
import type { NavMenuItem } from '@/types/navigation/navMenu'
import type { TabSegment } from '@/types/navigation/tabs'
import { TAB_SEGMENTS } from '@/types/navigation/tabs'
import type { DashboardSection } from '@/types/ui/dashboard'
import { tabSegmentIndex } from '@/utils/tabBarIndicator'
import {
  getTabSegmentLabel,
  tabSegmentToDashboardSection
} from '@/utils/tabSegment'
import {
  applyEdgeRubberBand,
  computeIncomingSlideStart,
  getAdjacentTabSegment,
  shouldCommitTabSwipe,
  tabSwipeIndicatorProgress
} from '@/utils/tabSwipe'

// Buttons and dashboards hang from the same line under the title.
const BODY_OFFSET = 60

const BUTTON_ICON_SIZE = 16
const BUTTON_ICON_OPACITY = 0.4
const BUTTON_ICON_OPACITY_SOON = 0.18
const BUTTON_ICON_GAP = 10
const BUTTON_ICON_MARGIN_OFFSET = -8

const SLIDE_ENTRY_OFFSET_RATIO = 0.16
const SLIDE_DURATION_MS = 220
const SWIPE_SNAP_BACK_MS = 180
const SWIPE_ACTIVE_OFFSET_X = 20
const SWIPE_FAIL_OFFSET_Y = 12

function LiveSignerDashboard({
  onNavigate
}: {
  onNavigate: (route: Href) => void
}) {
  const data = useSignerDashboardData()
  return <SSSignerDashboard data={data} onNavigate={onNavigate} />
}

function LiveExplorerDashboard({
  onNavigate
}: {
  onNavigate: (route: Href) => void
}) {
  const data = useExplorerDashboardData()
  const selectNetwork = useExplorerNetworkSelection()
  return (
    <SSExplorerDashboard
      data={data}
      onNavigate={onNavigate}
      onSelectNetwork={selectNetwork}
    />
  )
}

function LiveConverterDashboard({
  onNavigate
}: {
  onNavigate: (route: Href) => void
}) {
  const data = useConverterDashboardData()
  return <SSConverterDashboard data={data} onNavigate={onNavigate} />
}

function LiveSectionDashboard({
  section,
  onNavigate
}: {
  section: DashboardSection
  onNavigate: (route: Href) => void
}) {
  if (section === 'explorer') {
    return <LiveExplorerDashboard onNavigate={onNavigate} />
  }
  if (section === 'converter') {
    return <LiveConverterDashboard onNavigate={onNavigate} />
  }
  return <LiveSignerDashboard onNavigate={onNavigate} />
}

export default function Home() {
  const tabSegment = useTabSegment()
  const tab = getTabSegmentLabel(tabSegment)
  const section = tabSegmentToDashboardSection(tabSegment)
  const viewMode = useSettingsStore((state) => state.tabViewMode)
  const router = useRouter()
  const { width: screenWidth } = useWindowDimensions()
  const tabTransition = useTabTransition()
  const indicatorIndex = useContext(TabBarIndicatorContext)
  const pages = navMenuGroups.find((group) => group.title === tab)?.items

  const [useRevealOnThisTab] = useState(() =>
    tabTransition ? tabTransition.consumeLanding() : true
  )
  const revealTrigger = useSharedValue(0)
  const slideX = useSharedValue(0)

  useFocusEffect(
    useCallback(() => {
      if (!tabTransition) {
        revealTrigger.set(revealTrigger.get() + 1)
        return
      }
      const { direction, handOffTranslationX } =
        tabTransition.consumeSlide(tabSegment)
      if (useRevealOnThisTab && revealTrigger.get() === 0 && direction === 0) {
        revealTrigger.set(1)
        return
      }
      if (direction !== 0) {
        const startOffset = computeIncomingSlideStart(
          direction,
          handOffTranslationX,
          screenWidth,
          SLIDE_ENTRY_OFFSET_RATIO
        )
        slideX.set(startOffset)
        slideX.set(
          withTiming(0, {
            duration: SLIDE_DURATION_MS,
            easing: Easing.out(Easing.cubic)
          })
        )
      }
    }, [
      revealTrigger,
      screenWidth,
      slideX,
      tabSegment,
      tabTransition,
      useRevealOnThisTab
    ])
  )

  function commitSwipeToTab(target: TabSegment, translationX: number) {
    tabTransition?.recordSwipeHandOff(translationX)
    router.navigate(`/(authenticated)/(tabs)/${target}`)
  }

  const currentIndex = tabSegmentIndex(tabSegment)
  const hasPrevTab = currentIndex > 0
  const hasNextTab = currentIndex < TAB_SEGMENTS.length - 1

  const swipeGesture = Gesture.Pan()
    .activeOffsetX([-SWIPE_ACTIVE_OFFSET_X, SWIPE_ACTIVE_OFFSET_X])
    .failOffsetY([-SWIPE_FAIL_OFFSET_Y, SWIPE_FAIL_OFFSET_Y])
    .onUpdate((event) => {
      'worklet'
      const clampedX = applyEdgeRubberBand(
        event.translationX,
        hasPrevTab,
        hasNextTab
      )
      slideX.set(clampedX)
      if (indicatorIndex) {
        indicatorIndex.set(
          tabSwipeIndicatorProgress(currentIndex, clampedX, screenWidth)
        )
      }
    })
    .onEnd((event, success) => {
      'worklet'
      const target = getAdjacentTabSegment(tabSegment, event.translationX)
      if (
        success &&
        target &&
        shouldCommitTabSwipe(event.translationX, event.velocityX, screenWidth)
      ) {
        const handOffX = event.translationX
        slideX.set(0)
        scheduleOnRN(commitSwipeToTab, target, handOffX)
        return
      }
      slideX.set(
        withTiming(0, {
          duration: SWIPE_SNAP_BACK_MS,
          easing: Easing.out(Easing.cubic)
        })
      )
      if (indicatorIndex) {
        indicatorIndex.set(withSpring(currentIndex, TAB_INDICATOR_SPRING))
      }
    })

  const slideAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slideX.get() }]
  }))

  const handlePress = useCallback(
    (page: NavMenuItem) => {
      if (page.isSoon) {
        router.navigate({
          params: { title: page.title },
          pathname: '/upcoming'
        })
      } else if (page.url) {
        router.navigate(page.url)
      }
    },
    [router]
  )

  function handleNavigateRoute(route: Href) {
    router.navigate(route)
  }

  const isDashboard = viewMode === 'dashboard'
  const rootReveal = useRevealOnThisTab
    ? { startIndex: 0, trigger: revealTrigger }
    : null
  const bodyReveal = useRevealOnThisTab
    ? { startIndex: 1, trigger: revealTrigger }
    : null

  return (
    <GestureDetector gesture={swipeGesture}>
      <Animated.View style={[styles.slideContainer, slideAnimatedStyle]}>
        <RevealContext value={rootReveal}>
          <ScrollView showsVerticalScrollIndicator={false}>
            <SSMainLayout style={styles.mainLayout}>
              <SSRevealItem index={0}>
                <SSHStack>
                  <View style={styles.headerContainer}>
                    <SSText
                      uppercase
                      size="2xl"
                      weight="light"
                      style={styles.headerText}
                    >
                      {tab}
                    </SSText>
                  </View>
                </SSHStack>
              </SSRevealItem>
              {isDashboard ? (
                <RevealContext value={bodyReveal}>
                  <View style={styles.body}>
                    <LiveSectionDashboard
                      section={section}
                      onNavigate={handleNavigateRoute}
                    />
                  </View>
                </RevealContext>
              ) : (
                <SSVStack style={styles.body}>
                  {pages?.map((page, index) => (
                    <SSRevealItem
                      key={`${index}-${tab}/${page.title}`}
                      index={index + 1}
                    >
                      <SSHStack>
                        <View style={styles.buttonContainer}>
                          <SSButton
                            icon={
                              <View style={styles.buttonContent}>
                                <View
                                  style={[
                                    styles.buttonIcon,
                                    page.isSoon && styles.buttonIconSoon
                                  ]}
                                >
                                  <page.icon
                                    width={BUTTON_ICON_SIZE}
                                    height={BUTTON_ICON_SIZE}
                                  />
                                </View>
                                <SSText
                                  uppercase
                                  style={[
                                    styles.buttonText,
                                    page.isSoon && styles.buttonTextSoon
                                  ]}
                                >
                                  {page.title}
                                </SSText>
                              </View>
                            }
                            onPress={() => handlePress(page)}
                            variant="elevated"
                            verticalIndex={index}
                            totalButtonsVertical={pages.length}
                          />
                        </View>
                      </SSHStack>
                    </SSRevealItem>
                  ))}
                </SSVStack>
              )}
            </SSMainLayout>
          </ScrollView>
        </RevealContext>
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  body: {
    marginTop: BODY_OFFSET
  },
  buttonContainer: {
    flex: 1
  },
  buttonContent: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: BUTTON_ICON_GAP,
    marginLeft: BUTTON_ICON_MARGIN_OFFSET
  },
  buttonIcon: {
    opacity: BUTTON_ICON_OPACITY
  },
  buttonIconSoon: {
    opacity: BUTTON_ICON_OPACITY_SOON
  },
  buttonText: {
    color: Colors.white
  },
  buttonTextSoon: {
    color: Colors.gray[450]
  },
  headerContainer: {
    alignItems: 'center',
    flex: 1
  },
  headerText: {
    color: Colors.gray[500],
    letterSpacing: 6,
    lineHeight: 26,
    textShadowColor: 'rgba(255,255,255,0.12)',
    textShadowOffset: { height: 0, width: 0 },
    textShadowRadius: 10
  },
  mainLayout: {
    flexGrow: 1,
    marginBottom: 50,
    paddingTop: 50
  },
  slideContainer: {
    flex: 1
  }
})
