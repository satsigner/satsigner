import { Platform } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import { SSIconDashboardGrid, SSIconListRectangles } from '@/components/icons'
import SSIconButton from '@/components/SSIconButton'
import {
  HEADER_CHROME_EYE_TUCK,
  HEADER_CHROME_HIT_BOX,
  HEADER_CHROME_SETTINGS_ICON_SIZE,
  HEADER_ICON_STROKE
} from '@/constants/headerChrome'
import { t } from '@/locales'
import { useSettingsStore } from '@/store/settings'
import type { DashboardSection } from '@/types/ui/dashboard'

type SSHeaderViewModeButtonProps = {
  section: DashboardSection
}

const IOS_STYLE = { marginRight: 10 }
const ANDROID_STYLE = [
  HEADER_CHROME_HIT_BOX,
  { marginRight: -HEADER_CHROME_EYE_TUCK }
]

function SSHeaderViewModeButton({ section }: SSHeaderViewModeButtonProps) {
  const [viewMode, toggleTabViewMode] = useSettingsStore(
    useShallow((state) => [
      state.tabViewModes[section],
      state.toggleTabViewMode
    ])
  )

  function handlePress() {
    toggleTabViewMode(section)
  }

  const isDashboard = viewMode === 'dashboard'

  return (
    <SSIconButton
      accessibilityLabel={
        isDashboard
          ? t('dashboard.toggle.switchToList')
          : t('dashboard.toggle.switchToDashboard')
      }
      style={Platform.OS === 'android' ? ANDROID_STYLE : IOS_STYLE}
      onPress={handlePress}
    >
      {isDashboard ? (
        <SSIconListRectangles
          height={HEADER_CHROME_SETTINGS_ICON_SIZE}
          stroke={HEADER_ICON_STROKE}
          width={HEADER_CHROME_SETTINGS_ICON_SIZE}
        />
      ) : (
        <SSIconDashboardGrid
          height={HEADER_CHROME_SETTINGS_ICON_SIZE}
          stroke={HEADER_ICON_STROKE}
          width={HEADER_CHROME_SETTINGS_ICON_SIZE}
        />
      )}
    </SSIconButton>
  )
}

export default SSHeaderViewModeButton
