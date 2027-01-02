import '@/utils/polyfills'
import '@/lib/networkLog'
import { QueryClientProvider } from '@tanstack/react-query'
import {
  Slot,
  useGlobalSearchParams,
  useNavigationContainerRef,
  useSegments
} from 'expo-router'
import { DarkTheme, ThemeProvider } from 'expo-router/react-navigation'
import * as SystemUI from 'expo-system-ui'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { AppState, Platform, StyleSheet, View } from 'react-native'
import type { AppStateStatus } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import NfcManager from 'react-native-nfc-manager'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Toaster } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSDevConsole from '@/components/SSDevConsole'
import SSImageActionsSheet from '@/components/SSImageActionsSheet'
import SSIntroAnimation from '@/components/SSIntroAnimation'
import { PRIVACY_OVERLAY_HIDE_DELAY_MS } from '@/constants/privacy'
import { MS_PER_SECOND } from '@/constants/time'
import { queryClient } from '@/lib/queryClient'
import {
  hidePrivacyCurtain,
  setPrivacyCurtainEnabled
} from '@/modules/ss-privacy-curtain'
import {
  getLastBackgroundTimestamp,
  setLastBackgroundTimestamp
} from '@/storage/mmkv'
import { useAuthStore } from '@/store/auth'
import { useDevConsoleStore } from '@/store/devConsole'
import { useImageActionsStore } from '@/store/imageActions'
import { useIntroStore } from '@/store/intro'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'
import { Colors } from '@/styles'
import { toasterStyles } from '@/styles/toaster'
import { nextAppLifecycleStep } from '@/utils/appLifecycle'
import type { AppLifecycleStep } from '@/utils/appLifecycle'
import { disableReachabilityRequests } from '@/utils/connectivity'
import { installDevConsole, isDevConsoleAvailable } from '@/utils/devConsole'
import { installDevErrorReporting } from '@/utils/devErrorReporting'
import { saveLastRoute } from '@/utils/lastRouteSession'

// Dev-only: crashes/rejections log symbolicated source file:line to the
// Metro console. Installed before any component code runs.
installDevErrorReporting()
installDevConsole()
disableReachabilityRequests()

const DEV_CONSOLE_AVAILABLE = isDevConsoleAvailable()

async function setAndroidBackgroundColor() {
  try {
    await SystemUI.setBackgroundColorAsync(Colors.gray[950])
  } catch {
    // Rejects when the activity is already gone; the color is only cosmetic.
  }
}

if (Platform.OS === 'android') {
  void setAndroidBackgroundColor()
}

/** Own component so image selection re-renders only the sheet. */
function ImageActionsSheetMount() {
  const [selectedImage, clearSelectedImage] = useImageActionsStore(
    useShallow((state) => [state.selectedImage, state.clearSelectedImage])
  )

  return (
    <SSImageActionsSheet
      selectedImage={selectedImage}
      onDismiss={clearSelectedImage}
    />
  )
}

const appTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: Colors.gray[950]
  }
}

export default function RootLayout() {
  const [firstTime, requiresAuth, skipPin, setLockTriggered] = useAuthStore(
    useShallow((state) => [
      state.firstTime,
      state.requiresAuth,
      state.skipPin,
      state.setLockTriggered
    ])
  )

  const [introVisible, introForceFirstTime, hideIntro] = useIntroStore(
    useShallow((state) => [
      state.visible,
      state.forceFirstTime,
      state.hideIntro
    ])
  )

  const devConsoleEnabled = useDevConsoleStore((state) => state.enabled)

  const appState = useRef(AppState.currentState)
  const wasBackgrounded = useRef(false)
  const navigationRef = useNavigationContainerRef()
  const segments = useSegments()
  const searchParams = useGlobalSearchParams()
  const saveCurrentRoute = useEffectEvent(() => {
    const rootState = navigationRef.isReady()
      ? navigationRef.getRootState()
      : undefined
    void saveLastRoute({ rootState, searchParams, segments })
  })
  const overlayHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [privacyScreenVisible, setPrivacyScreenVisible] = useState(false)
  const [authHydrated, setAuthHydrated] = useState(() =>
    useAuthStore.persist.hasHydrated()
  )
  const introOverlayVisible =
    authHydrated && introVisible && (firstTime || introForceFirstTime)

  useEffect(() => {
    if (!authHydrated) {
      return
    }
    setPrivacyCurtainEnabled(requiresAuth && !skipPin)
  }, [authHydrated, requiresAuth, skipPin])

  useEffect(() => {
    if (authHydrated) {
      return
    }
    return useAuthStore.persist.onFinishHydration(() => {
      setAuthHydrated(true)
    })
  }, [authHydrated])

  function applyPrivacyOverlay(overlay: AppLifecycleStep['overlay']) {
    if (overlay === 'show') {
      setPrivacyScreenVisible(true)
      return
    }
    if (overlay === 'hide') {
      setPrivacyScreenVisible(false)
      hidePrivacyCurtain()
      return
    }
    if (overlay === 'hideSoon') {
      overlayHideTimer.current = setTimeout(() => {
        overlayHideTimer.current = null
        setPrivacyScreenVisible(false)
        hidePrivacyCurtain()
      }, PRIVACY_OVERLAY_HIDE_DELAY_MS)
    }
  }

  // Registered once on mount, so auth settings are read from the store at
  // event time; render-time values would stay frozen at the first render.
  // A hide still pending from an earlier return must not fire after the app
  // went back to the background, or the screen shows in the app switcher.
  function handleAppStateChanged(nextAppState: AppStateStatus) {
    if (overlayHideTimer.current) {
      clearTimeout(overlayHideTimer.current)
      overlayHideTimer.current = null
    }
    const {
      requiresAuth: currentRequiresAuth,
      lockDeltaTime,
      skipPin: currentSkipPin
    } = useAuthStore.getState()
    const authActive = currentRequiresAuth && !currentSkipPin
    const step = nextAppLifecycleStep({
      lockDeltaTime,
      next: nextAppState,
      previous: appState.current,
      requiresAuth: authActive,
      secondsAway:
        (Date.now() - (getLastBackgroundTimestamp() || 0)) / MS_PER_SECOND,
      wasBackgrounded: wasBackgrounded.current
    })
    if (nextAppState === 'background') {
      wasBackgrounded.current = true
    } else if (nextAppState === 'active') {
      wasBackgrounded.current = false
    }
    if (step.recordBackground) {
      setLastBackgroundTimestamp(Date.now())
      saveCurrentRoute()
    }
    if (step.lock) {
      setLockTriggered(true)
    }
    applyPrivacyOverlay(step.overlay)
    if (step.clearExpiredPayjoin) {
      usePayjoinSessionsStore.getState().clearExpiredSessions()
    }
    appState.current = nextAppState
  }

  useEffect(() => {
    if (!firstTime) {
      setLockTriggered(true)
    }

    const subscription = AppState.addEventListener(
      'change',
      handleAppStateChanged
    )

    return () => {
      subscription.remove()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    async function initNfc() {
      try {
        await NfcManager.start()
      } catch {
        // NFC init fails on emulators / devices without NFC — safe to ignore
      }
    }
    initNfc()
  }, [])

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <GestureHandlerRootView style={styles.root}>
          <KeyboardProvider>
            <ThemeProvider value={appTheme}>
              <View style={styles.container}>
                <Slot />
              </View>
            </ThemeProvider>
            {privacyScreenVisible && <View style={styles.privacyScreen} />}
            {introOverlayVisible ? (
              <SSIntroAnimation
                firstTime={firstTime || introForceFirstTime}
                onComplete={hideIntro}
              />
            ) : null}
            <ImageActionsSheetMount />
            <Toaster
              theme="dark"
              position="top-center"
              style={toasterStyles.toaster}
            />
            {DEV_CONSOLE_AVAILABLE && devConsoleEnabled ? (
              <SSDevConsole />
            ) : null}
          </KeyboardProvider>
        </GestureHandlerRootView>
      </QueryClientProvider>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.gray[950],
    flex: 1
  },
  privacyScreen: {
    backgroundColor: Colors.gray[950],
    inset: 0,
    position: 'absolute',
    zIndex: 999
  },
  root: {
    flex: 1
  }
})
