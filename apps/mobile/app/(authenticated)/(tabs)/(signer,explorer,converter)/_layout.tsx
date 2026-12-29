import { Stack, usePathname, useSegments } from 'expo-router'
import { View } from 'react-native'
import type { ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import SSServiceConnectBar from '@/components/SSServiceConnectBar'
import {
  getStackHeaderHeight,
  SSHeaderLeft,
  SSHeaderRight,
  SSHeaderTitle
} from '@/components/SSTabHeader'
import { useManualServiceConnect } from '@/hooks/useManualServiceConnect'
import { TabSegmentContext } from '@/hooks/useTabSegment'
import { Colors } from '@/styles'
import { showNavigation } from '@/utils/navigation'
import { getTabSegmentLabel, toTabSegment } from '@/utils/tabSegment'

export default function StackLayout(params: { segment?: string }) {
  const currentPath = usePathname()
  const segments = useSegments()
  const insets = useSafeAreaInsets()
  const { connect, isWaiting } = useManualServiceConnect(currentPath)
  const isShowNav = showNavigation(currentPath, segments.length)
  const tabSegment = toTabSegment(params?.segment)

  const stackHeaderStyle: ViewStyle = {
    backgroundColor: Colors.gray[950],
    height: getStackHeaderHeight(insets.top)
  }

  return (
    <TabSegmentContext value={tabSegment}>
      <Stack
        screenOptions={{
          contentStyle: {
            backgroundColor: Colors.gray[950]
          },
          // iOS 26 lets a swipe anywhere on the screen go back, which takes
          // over sliders and charts. Only the screen edge may do that.
          fullScreenGestureEnabled: false,
          headerBackVisible: false,
          headerBackground: () => (
            <View
              style={{
                alignItems: 'center',
                backgroundColor: Colors.gray[950],
                height: '100%',
                justifyContent: 'center'
              }}
            />
          ),
          headerLeft: () => <SSHeaderLeft isShowNav={isShowNav} />,
          headerRight: () => <SSHeaderRight isShowNav={isShowNav} />,
          // Native stack also applies the height; Expo's Stack typings only list backgroundColor.
          headerStyle: stackHeaderStyle,
          headerTintColor: Colors.gray[200],
          headerTitle: () => <SSHeaderTitle />,
          headerTitleAlign: 'center'
        }}
      >
        <Stack.Screen
          name="index"
          options={{
            headerShown: false,
            title: getTabSegmentLabel(tabSegment)
          }}
        />
        <Stack.Screen
          name="settings/changePin"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="settings/duressPin"
          options={{ headerShown: false }}
        />
      </Stack>
      {isWaiting ? <SSServiceConnectBar onConnect={connect} /> : null}
    </TabSegmentContext>
  )
}
