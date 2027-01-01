import { useSettingsStore } from '@/store/settings'
import { isDevConsoleAvailable } from '@/utils/devConsole'

const DEVELOPER_MODE_TAP_COUNT = 7
const DEVELOPER_MODE_TAP_WINDOW_MS = 3000

const versionTaps: number[] = []

function isDeveloperModeAvailable(developerModeEnabled: boolean): boolean {
  return isDevConsoleAvailable() || developerModeEnabled
}

/**
 * Counts taps on the version row in Settings → About. In production builds,
 * the seventh tap within the window toggles Developer settings on or off and
 * returns the new state; other taps and dev builds return null.
 */
function registerDeveloperModeTap(now = Date.now()): boolean | null {
  if (isDevConsoleAvailable()) {
    return null
  }
  const recent = versionTaps.filter(
    (time) => now - time < DEVELOPER_MODE_TAP_WINDOW_MS
  )
  versionTaps.splice(0, versionTaps.length, ...recent, now)
  if (versionTaps.length < DEVELOPER_MODE_TAP_COUNT) {
    return null
  }
  versionTaps.splice(0)
  const { developerModeEnabled, setDeveloperModeEnabled } =
    useSettingsStore.getState()
  const nextEnabled = !developerModeEnabled
  setDeveloperModeEnabled(nextEnabled)
  return nextEnabled
}

function resetDeveloperModeTaps(): void {
  versionTaps.splice(0)
}

export {
  DEVELOPER_MODE_TAP_COUNT,
  DEVELOPER_MODE_TAP_WINDOW_MS,
  isDeveloperModeAvailable,
  registerDeveloperModeTap,
  resetDeveloperModeTaps
}
