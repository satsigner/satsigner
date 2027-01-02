import { usePathname, useRouter } from 'expo-router'
import { StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { SSIconChatBubble } from '@/components/icons'
import SSPressable from '@/components/SSPressable'
import { LOCAL_INTELLIGENCE_CHAT_ROUTE } from '@/constants/localLlm'
import { t } from '@/locales'
import { useSettingsStore } from '@/store/settings'
import { Colors } from '@/styles'

const FAB_SIZE = 56
const FAB_ICON_SIZE = 24
const FAB_MARGIN_RIGHT = 18
/** Sits cleanly above the bottom tab bar (62px + padding) and safe area. */
const FAB_TAB_BAR_OFFSET = 84
const FAB_Z_INDEX = 900

function isIntelligenceChatPath(pathname: string): boolean {
  return (
    pathname === LOCAL_INTELLIGENCE_CHAT_ROUTE ||
    pathname.startsWith(`${LOCAL_INTELLIGENCE_CHAT_ROUTE}/`)
  )
}

/**
 * Persistent floating circular button in the bottom-right corner that opens
 * the on-device Satsigner Intelligence chat. Rendered only when local
 * intelligence is enabled in Settings and hidden while already inside the
 * intelligence chat screen.
 */
export default function SSIntelligenceFloatingButton() {
  const localLlmEnabled = useSettingsStore((state) => state.localLlmEnabled)
  const pathname = usePathname()
  const router = useRouter()
  const insets = useSafeAreaInsets()

  if (!localLlmEnabled || isIntelligenceChatPath(pathname)) {
    return null
  }

  function handlePress() {
    router.push(LOCAL_INTELLIGENCE_CHAT_ROUTE)
  }

  return (
    <SSPressable
      accessibilityLabel={t('intelligence.fab.accessibilityLabel')}
      accessibilityRole="button"
      activeOpacity={0.75}
      onPress={handlePress}
      style={[
        styles.fab,
        {
          bottom: insets.bottom + FAB_TAB_BAR_OFFSET,
          right: FAB_MARGIN_RIGHT
        }
      ]}
    >
      <SSIconChatBubble
        width={FAB_ICON_SIZE}
        height={FAB_ICON_SIZE}
        color={Colors.white}
      />
    </SSPressable>
  )
}

const styles = StyleSheet.create({
  fab: {
    alignItems: 'center',
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[500],
    borderRadius: FAB_SIZE / 2,
    borderWidth: 1,
    elevation: 10,
    height: FAB_SIZE,
    justifyContent: 'center',
    position: 'absolute',
    shadowColor: Colors.black,
    shadowOffset: { height: 4, width: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    width: FAB_SIZE,
    zIndex: FAB_Z_INDEX
  }
})
