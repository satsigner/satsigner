import { useSettingsStore } from '@/store/settings'
import * as devConsole from '@/utils/devConsole'
import {
  DEVELOPER_MODE_TAP_COUNT,
  DEVELOPER_MODE_TAP_WINDOW_MS,
  isDeveloperModeAvailable,
  registerDeveloperModeTap,
  resetDeveloperModeTaps
} from '@/utils/developerMode'

describe('developer mode gating', () => {
  beforeEach(() => {
    resetDeveloperModeTaps()
    useSettingsStore.setState({ developerModeEnabled: false })
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe('isDeveloperModeAvailable', () => {
    it('is always available on dev and branch builds', () => {
      jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(true)

      expect(isDeveloperModeAvailable(false)).toBe(true)
      expect(isDeveloperModeAvailable(true)).toBe(true)
    })

    it('is hidden by default in production builds until opted in', () => {
      jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(false)

      expect(isDeveloperModeAvailable(false)).toBe(false)
      expect(isDeveloperModeAvailable(true)).toBe(true)
    })
  })

  describe('registerDeveloperModeTap', () => {
    it('does nothing on dev builds', () => {
      jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(true)

      for (let i = 0; i < DEVELOPER_MODE_TAP_COUNT; i += 1) {
        expect(registerDeveloperModeTap(1000 + i * 100)).toBeNull()
      }
      expect(useSettingsStore.getState().developerModeEnabled).toBe(false)
    })

    it('toggles developer mode on the seventh tap within the window in production', () => {
      jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(false)

      for (let i = 0; i < DEVELOPER_MODE_TAP_COUNT - 1; i += 1) {
        expect(registerDeveloperModeTap(1000 + i * 100)).toBeNull()
      }
      expect(useSettingsStore.getState().developerModeEnabled).toBe(false)

      expect(
        registerDeveloperModeTap(1000 + (DEVELOPER_MODE_TAP_COUNT - 1) * 100)
      ).toBe(true)
      expect(useSettingsStore.getState().developerModeEnabled).toBe(true)

      for (let i = 0; i < DEVELOPER_MODE_TAP_COUNT - 1; i += 1) {
        expect(registerDeveloperModeTap(5000 + i * 100)).toBeNull()
      }
      expect(
        registerDeveloperModeTap(5000 + (DEVELOPER_MODE_TAP_COUNT - 1) * 100)
      ).toBe(false)
      expect(useSettingsStore.getState().developerModeEnabled).toBe(false)
    })

    it('drops taps older than the tap window', () => {
      jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(false)

      for (let i = 0; i < DEVELOPER_MODE_TAP_COUNT - 1; i += 1) {
        expect(registerDeveloperModeTap(1000 + i * 100)).toBeNull()
      }
      expect(
        registerDeveloperModeTap(1000 + DEVELOPER_MODE_TAP_WINDOW_MS + 1000)
      ).toBeNull()
      expect(useSettingsStore.getState().developerModeEnabled).toBe(false)
    })
  })
})
