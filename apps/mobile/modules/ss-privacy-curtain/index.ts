import { requireOptionalNativeModule } from 'expo-modules-core'

type SsPrivacyCurtainNative = {
  hideCurtain(): void
  setEnabled(enabled: boolean): void
}

const native =
  requireOptionalNativeModule<SsPrivacyCurtainNative>('SsPrivacyCurtain')

/**
 * Enable or disable the native OS-level privacy curtain that covers the window
 * synchronously when the app resigns active / pauses, before the OS takes the
 * app-switcher snapshot or locks the screen.
 */
export function setPrivacyCurtainEnabled(enabled: boolean) {
  native?.setEnabled(enabled)
}

/**
 * Dismiss the native privacy curtain once JS has rendered the appropriate
 * screen (either the /unlock PIN screen or the unlocked session).
 */
export function hidePrivacyCurtain() {
  native?.hideCurtain()
}
