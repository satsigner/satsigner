import { Redirect } from 'expo-router'
import type { ReactNode } from 'react'

import { useSettingsStore } from '@/store/settings'
import { isDeveloperModeAvailable } from '@/utils/developerMode'

type SSDeveloperRouteProps = {
  children: ReactNode
}

function SSDeveloperRoute({ children }: SSDeveloperRouteProps) {
  const developerModeEnabled = useSettingsStore(
    (state) => state.developerModeEnabled
  )
  if (!isDeveloperModeAvailable(developerModeEnabled)) {
    return <Redirect href="/settings" />
  }
  return children
}

export default SSDeveloperRoute
