import { LinearGradient } from 'expo-linear-gradient'
import { usePathname, useRouter, useSegments } from 'expo-router'
import { TopTabs } from 'expo-router/js-top-tabs'
import type { MaterialTopTabBarProps } from 'expo-router/js-top-tabs'
import { useState } from 'react'
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import type { LayoutChangeEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  SSIconConverter,
  SSIconConverterActive,
  SSIconExplorer,
  SSIconExplorerActive,
  SSIconSigner,
  SSIconSignerActive
} from '@/components/icons'
import { SSTabRootHeader } from '@/components/SSTabHeader'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import { text } from '@/styles/sizes'
import { DEFAULT_TAB_SEGMENT, TAB_SEGMENTS } from '@/types/navigation/tabs'
import type { TabSegment } from '@/types/navigation/tabs'
import { showNavigation } from '@/utils/navigation'
import {
  TAB_BAR_INDICATOR_RADIUS,
  TAB_BAR_ITEM_WIDTH,
  TAB_POSITION_INPUT_RANGE,
  tabIndicatorOutputRange,
  tabSegmentIndex,
  tabSelectionOutputRange
} from '@/utils/tabBarIndicator'
import {
  getTabSegmentLabel,
  isTabRootRoute,
  isTabSegment
} from '@/utils/tabSegment'

export const unstable_settings = {
  anchor: DEFAULT_TAB_SEGMENT
}

const TAB_BAR_PADDING_Y = 8
const TAB_BAR_ITEM_HEIGHT = 54
const TAB_BAR_HEIGHT = TAB_BAR_PADDING_Y + TAB_BAR_ITEM_HEIGHT

const ACTIVE_OPACITY = 1
const INACTIVE_OPACITY = 0.55
const PRESS_IN_MS = 90
const PRESS_OUT_MS = 140
const PRESS_SCALE = 0.97

const TAB_TOP_BORDER_GRADIENTS: Record<
  TabSegment,
  {
    colors: readonly [string, string, string, string]
    locations: [number, number, number, number]
  }
> = {
  '(converter)': {
    colors: [
      'rgba(255,255,255,0.0)',
      'rgba(255,255,255,0.05)',
      'rgba(255,255,255,0.20)',
      'rgba(255,255,255,0.08)'
    ] as const,
    locations: [0.3, 0.62, 0.84, 1]
  },
  '(explorer)': {
    colors: [
      'rgba(255,255,255,0.08)',
      'rgba(255,255,255,0.20)',
      'rgba(255,255,255,0.05)',
      'rgba(255,255,255,0.0)'
    ] as const,
    locations: [0, 0.16, 0.38, 0.7]
  },
  '(signer)': {
    colors: [
      'rgba(255,255,255,0.02)',
      'rgba(255,255,255,0.22)',
      'rgba(255,255,255,0.02)',
      'rgba(255,255,255,0.0)'
    ] as const,
    locations: [0, 0.5, 0.85, 1]
  }
}

const TAB_ICONS: Record<
  TabSegment,
  { ActiveIcon: React.ElementType; InactiveIcon: React.ElementType }
> = {
  '(converter)': {
    ActiveIcon: SSIconConverterActive,
    InactiveIcon: SSIconConverter
  },
  '(explorer)': {
    ActiveIcon: SSIconExplorerActive,
    InactiveIcon: SSIconExplorer
  },
  '(signer)': {
    ActiveIcon: SSIconSignerActive,
    InactiveIcon: SSIconSigner
  }
}

function TabBarIndicatorGlass() {
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.tabBarGlassContainer]}
    >
      <LinearGradient
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        colors={['#0E0E0E', '#060606']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
      />
      <LinearGradient
        pointerEvents="none"
        style={[styles.glassBorder, styles.glassBorderTop]}
        colors={[
          'rgba(255,255,255,0.05)',
          'rgba(255,255,255,0.12)',
          'rgba(255,255,255,0.03)'
        ]}
        locations={[0, 0.35, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
      />
      <LinearGradient
        pointerEvents="none"
        style={[styles.glassBorder, styles.glassBorderBottom]}
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.18)', 'rgba(0,0,0,0)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
      />
      <LinearGradient
        pointerEvents="none"
        style={[styles.glassBorder, styles.glassBorderLeft]}
        colors={['rgba(255,255,255,0.08)', 'rgba(255,255,255,0.02)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
      />
      <LinearGradient
        pointerEvents="none"
        style={[styles.glassBorder, styles.glassBorderRight]}
        colors={['rgba(255,255,255,0.04)', 'rgba(255,255,255,0.01)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
      />
    </View>
  )
}

type TabBarBackgroundProps = {
  barWidth: number
  position: MaterialTopTabBarProps['position']
}

function TabBarBackground({ barWidth, position }: TabBarBackgroundProps) {
  const indicatorTranslateX = position.interpolate({
    extrapolate: 'clamp',
    inputRange: TAB_POSITION_INPUT_RANGE,
    outputRange: tabIndicatorOutputRange(barWidth)
  })

  return (
    <View pointerEvents="none" style={styles.tabBarBackground}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.tabBarIndicator,
          {
            opacity: barWidth > 0 ? 1 : 0,
            transform: [{ translateX: indicatorTranslateX }]
          }
        ]}
      >
        <TabBarIndicatorGlass />
      </Animated.View>
      {TAB_SEGMENTS.map((segment) => {
        const segmentIndex = tabSegmentIndex(segment)
        const opacity = position.interpolate({
          extrapolate: 'clamp',
          inputRange: TAB_POSITION_INPUT_RANGE,
          outputRange: tabSelectionOutputRange(segmentIndex)
        })
        return (
          <Animated.View
            key={segment}
            pointerEvents="none"
            style={[styles.tabBarTopBorder, { opacity }]}
          >
            <LinearGradient
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
              colors={TAB_TOP_BORDER_GRADIENTS[segment].colors}
              locations={TAB_TOP_BORDER_GRADIENTS[segment].locations}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
            />
          </Animated.View>
        )
      })}
    </View>
  )
}

type TabBarIconProps = {
  position: MaterialTopTabBarProps['position']
  segment: TabSegment
}

function TabBarIcon({ position, segment }: TabBarIconProps) {
  const segmentIndex = tabSegmentIndex(segment)
  const { ActiveIcon, InactiveIcon } = TAB_ICONS[segment]
  const activeOpacity = position.interpolate({
    extrapolate: 'clamp',
    inputRange: TAB_POSITION_INPUT_RANGE,
    outputRange: tabSelectionOutputRange(segmentIndex, 1, 0)
  })
  const inactiveOpacity = position.interpolate({
    extrapolate: 'clamp',
    inputRange: TAB_POSITION_INPUT_RANGE,
    outputRange: tabSelectionOutputRange(segmentIndex, 0, 1)
  })

  return (
    <View style={styles.iconContainer}>
      <Animated.View
        pointerEvents="none"
        style={[styles.iconLayer, { opacity: inactiveOpacity }]}
      >
        <InactiveIcon />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[styles.iconLayer, { opacity: activeOpacity }]}
      >
        <ActiveIcon />
      </Animated.View>
    </View>
  )
}

type TabBarButtonProps = {
  label: string
  onPress: () => void
  position: MaterialTopTabBarProps['position']
  segment: TabSegment
}

function TabBarButton({
  label,
  onPress,
  position,
  segment
}: TabBarButtonProps) {
  const [pressScale] = useState(() => new Animated.Value(1))
  const segmentIndex = tabSegmentIndex(segment)
  const opacity = position.interpolate({
    extrapolate: 'clamp',
    inputRange: TAB_POSITION_INPUT_RANGE,
    outputRange: tabSelectionOutputRange(
      segmentIndex,
      ACTIVE_OPACITY,
      INACTIVE_OPACITY
    )
  })

  function handlePressIn() {
    Animated.timing(pressScale, {
      duration: PRESS_IN_MS,
      toValue: PRESS_SCALE,
      useNativeDriver: true
    }).start()
  }

  function handlePressOut() {
    Animated.timing(pressScale, {
      duration: PRESS_OUT_MS,
      toValue: 1,
      useNativeDriver: true
    }).start()
  }

  return (
    <View style={styles.tabBarButtonOuter}>
      <Animated.View
        style={{
          opacity,
          transform: [{ scale: pressScale }]
        }}
      >
        <Pressable
          accessibilityRole="tab"
          onPress={onPress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          style={styles.tabBarItem}
        >
          <View style={styles.tabBarButtonInner}>
            <TabBarIcon position={position} segment={segment} />
            <Text numberOfLines={1} style={styles.tabBarLabel}>
              {label}
            </Text>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  )
}

type CustomBottomTabBarProps = MaterialTopTabBarProps & {
  bottomInset: number
  isShowTab: boolean
  onPopTabRoot: (segment: TabSegment) => void
  segments: readonly string[]
}

function CustomBottomTabBar({
  bottomInset,
  descriptors,
  emitter,
  isShowTab,
  jumpTo,
  onPopTabRoot,
  position,
  segments,
  state
}: CustomBottomTabBarProps) {
  const [barWidth, setBarWidth] = useState(0)

  function handleLayout(event: LayoutChangeEvent) {
    const nextWidth = event.nativeEvent.layout.width
    if (nextWidth !== barWidth) {
      setBarWidth(nextWidth)
    }
  }

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.tabBar,
        {
          display: isShowTab ? 'flex' : 'none',
          height: TAB_BAR_HEIGHT + TAB_BAR_PADDING_Y + bottomInset,
          paddingBottom: TAB_BAR_PADDING_Y + bottomInset
        }
      ]}
    >
      <TabBarBackground barWidth={barWidth} position={position} />
      {state.routes.map((route) => {
        if (!isTabSegment(route.name)) {
          return null
        }
        const segment = route.name
        const label =
          descriptors[route.key]?.options.title ?? getTabSegmentLabel(segment)

        function handlePress() {
          const event = emitter.emit({
            canPreventDefault: true,
            target: route.key,
            type: 'tabPress'
          })
          if (event.defaultPrevented) {
            return
          }
          if (
            segments.includes(segment) &&
            segments.indexOf(segment) < segments.length - 1
          ) {
            onPopTabRoot(segment)
            return
          }
          jumpTo(route.key)
        }

        return (
          <TabBarButton
            key={route.key}
            label={label}
            onPress={handlePress}
            position={position}
            segment={segment}
          />
        )
      })}
    </View>
  )
}

export default function TabLayout() {
  const currentPath = usePathname()
  const router = useRouter()
  const segments: string[] = useSegments()
  const { bottom } = useSafeAreaInsets()
  const isShowTab = showNavigation(currentPath, segments.length)
  const isOnTabRoot = isTabRootRoute(segments)

  function handlePopTabRoot(segment: TabSegment) {
    router.navigate(`/(authenticated)/(tabs)/${segment}`)
  }

  return (
    <View style={styles.container}>
      {isOnTabRoot && <SSTabRootHeader />}
      <TopTabs
        backBehavior="initialRoute"
        pagerStyle={styles.pager}
        tabBarPosition="bottom"
        tabBar={(props) => (
          <CustomBottomTabBar
            {...props}
            bottomInset={bottom}
            isShowTab={isShowTab}
            onPopTabRoot={handlePopTabRoot}
            segments={segments}
          />
        )}
        screenOptions={{
          animationEnabled: true,
          lazy: false,
          sceneStyle: styles.scene,
          swipeEnabled: isOnTabRoot
        }}
      >
        <TopTabs.Screen
          name="(explorer)"
          options={{
            title: t('navigation.label.explorer')
          }}
        />
        <TopTabs.Screen
          name="(signer)"
          options={{
            title: t('navigation.label.signer')
          }}
        />
        <TopTabs.Screen
          name="(converter)"
          options={{
            title: t('navigation.label.converter')
          }}
        />
      </TopTabs>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.gray[950],
    flex: 1
  },
  glassBorder: {
    position: 'absolute'
  },
  glassBorderBottom: {
    bottom: 0,
    height: 1,
    left: 0,
    right: 0
  },
  glassBorderLeft: {
    bottom: 0,
    left: 0,
    top: 0,
    width: 1
  },
  glassBorderRight: {
    bottom: 0,
    right: 0,
    top: 0,
    width: 1
  },
  glassBorderTop: {
    height: 1,
    left: 0,
    right: 0,
    top: 0
  },
  iconContainer: {
    alignItems: 'center',
    height: 24,
    justifyContent: 'center',
    width: 14
  },
  iconLayer: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  pager: {
    backgroundColor: Colors.gray[950]
  },
  scene: {
    backgroundColor: Colors.gray[950]
  },
  tabBar: {
    alignItems: 'center',
    backgroundColor: Colors.gray[925],
    borderTopWidth: 0,
    flexDirection: 'row',
    overflow: 'hidden',
    paddingTop: TAB_BAR_PADDING_Y
  },
  tabBarBackground: {
    backgroundColor: Colors.gray[925],
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
    top: 0
  },
  tabBarButtonInner: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center'
  },
  tabBarButtonOuter: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center'
  },
  tabBarGlassContainer: {
    borderRadius: TAB_BAR_INDICATOR_RADIUS,
    overflow: 'hidden'
  },
  tabBarIndicator: {
    borderCurve: 'continuous',
    borderRadius: TAB_BAR_INDICATOR_RADIUS,
    height: TAB_BAR_ITEM_HEIGHT,
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    top: TAB_BAR_PADDING_Y,
    width: TAB_BAR_ITEM_WIDTH
  },
  tabBarItem: {
    alignItems: 'center',
    height: TAB_BAR_ITEM_HEIGHT,
    justifyContent: 'center',
    paddingBottom: 2,
    width: TAB_BAR_ITEM_WIDTH
  },
  tabBarLabel: {
    color: Colors.white,
    fontFamily: Typography.geistRegular,
    fontSize: text.fontSize.xxs,
    letterSpacing: 1,
    marginTop: 2,
    paddingBottom: 2,
    textTransform: 'uppercase'
  },
  tabBarTopBorder: {
    height: 1,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  }
})
