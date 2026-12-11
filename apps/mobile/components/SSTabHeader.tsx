import { useNavigation, useRouter } from 'expo-router'
import { useDrawerStatus } from 'expo-router/drawer'
import type { DrawerNavigationProp } from 'expo-router/drawer'
import { Platform, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useShallow } from 'zustand/react/shallow'

import {
  SSIconCloseThin,
  SSIconEyeOff,
  SSIconEyeOn,
  SSIconHamburger
} from '@/components/icons'
import SSIconBackArrow from '@/components/icons/SSIconBackArrow'
import SSHeaderSettingsButton from '@/components/SSHeaderSettingsButton'
import SSHeaderViewModeButton from '@/components/SSHeaderViewModeButton'
import SSIconButton from '@/components/SSIconButton'
import SSText from '@/components/SSText'
import {
  HEADER_CHROME_EDGE_NUDGE,
  HEADER_CHROME_EYE_TUCK,
  HEADER_CHROME_HIT_BOX,
  HEADER_CHROME_ICON_SIZE,
  HEADER_HEIGHT_TRIM_PX,
  HEADER_ICON_STROKE
} from '@/constants/headerChrome'
import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import { useSettingsStore } from '@/store/settings'
import { Colors } from '@/styles'

const HEADER_CLOSE_COLOR = 'rgba(255,255,255,0.6)'
const NATIVE_HEADER_SIDE_PADDING = 16

export function getStackHeaderHeight(topInset: number): number {
  const toolbarHeight = Platform.OS === 'ios' ? topInset + 44 : topInset + 56
  return toolbarHeight - HEADER_HEIGHT_TRIM_PX
}

export function SSHeaderLeft({ isShowNav }: { isShowNav: boolean }) {
  const router = useRouter()
  const nav = useNavigation<DrawerNavigationProp<Record<string, undefined>>>()
  const isDrawerOpen = useDrawerStatus() === 'open'
  const [privacyMode, togglePrivacyMode] = useSettingsStore(
    useShallow((state) => [state.privacyMode, state.togglePrivacyMode])
  )

  const iconSize = HEADER_CHROME_ICON_SIZE

  return (
    <SSHStack
      gap="none"
      style={{
        alignItems: 'center',
        marginLeft: -HEADER_CHROME_EDGE_NUDGE
      }}
    >
      {isShowNav ? (
        <SSIconButton
          style={HEADER_CHROME_HIT_BOX}
          onPress={() => nav.openDrawer()}
        >
          {isDrawerOpen ? (
            <SSIconCloseThin
              color={HEADER_CLOSE_COLOR}
              height={iconSize}
              width={iconSize}
            />
          ) : (
            <SSIconHamburger height={iconSize} width={iconSize} />
          )}
        </SSIconButton>
      ) : (
        <SSIconButton
          style={HEADER_CHROME_HIT_BOX}
          onPress={() => router.back()}
        >
          <SSIconBackArrow
            height={iconSize}
            stroke={HEADER_ICON_STROKE}
            width={iconSize}
          />
        </SSIconButton>
      )}
      <SSIconButton
        style={[HEADER_CHROME_HIT_BOX, { marginLeft: -HEADER_CHROME_EYE_TUCK }]}
        onPress={togglePrivacyMode}
      >
        {privacyMode ? (
          <SSIconEyeOff
            height={iconSize}
            stroke={HEADER_ICON_STROKE}
            width={iconSize}
          />
        ) : (
          <SSIconEyeOn
            height={iconSize}
            stroke={HEADER_ICON_STROKE}
            width={iconSize}
          />
        )}
      </SSIconButton>
    </SSHStack>
  )
}

export function SSHeaderRight({ isShowNav }: { isShowNav: boolean }) {
  return (
    <SSHStack gap="none" style={{ alignItems: 'center' }}>
      {isShowNav && <SSHeaderViewModeButton />}
      <SSHeaderSettingsButton />
    </SSHStack>
  )
}

export function SSHeaderTitle() {
  return (
    <SSText uppercase style={styles.title}>
      {t('app.name')}
    </SSText>
  )
}

/**
 * Shared header rendered above the TopTabs pager when on a tab root screen so
 * swiping horizontally between Explorer, Signer, and Converter only moves the
 * tab content underneath while the app header stays anchored.
 */
export function SSTabRootHeader() {
  const { top } = useSafeAreaInsets()
  const headerHeight = getStackHeaderHeight(top)

  return (
    <View
      style={[
        styles.container,
        {
          height: headerHeight,
          paddingTop: top
        }
      ]}
    >
      <View style={styles.row}>
        <View style={styles.side}>
          <SSHeaderLeft isShowNav />
        </View>
        <View pointerEvents="none" style={styles.centerTitle}>
          <SSHeaderTitle />
        </View>
        <View style={[styles.side, styles.sideRight]}>
          <SSHeaderRight isShowNav />
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  centerTitle: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  container: {
    backgroundColor: Colors.gray[950],
    justifyContent: 'center',
    paddingHorizontal: NATIVE_HEADER_SIDE_PADDING
  },
  row: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  side: {
    alignItems: 'center',
    flexDirection: 'row',
    zIndex: 1
  },
  sideRight: {
    justifyContent: 'flex-end'
  },
  title: {
    letterSpacing: 1
  }
})
