import { resetBrantaLookupPermits } from '@/api/branta'
import {
  DEFAULT_LOCK_DELTA_TIME_SECONDS,
  DEFAULT_PIN_MAX_TRIES
} from '@/config/auth'
import { clearAllStorage } from '@/storage/mmkv'
import { useAuthStore } from '@/store/auth'
import { useSettingsStore } from '@/store/settings'
import { DEFAULT_WORD_LIST } from '@/types/bips/39'
import { resetBrantaLogoConsent } from '@/utils/brantaLogoConsent'
import { DEFAULT_BRANTA_LOOKUP_MODE } from '@/utils/brantaLookupMode'
import { secureWipeAllWalletData } from '@/utils/secureWipe'

/**
 * Erases all wallets, identities, secrets and settings. The wipe comes first:
 * a failed one leaves its retry list in the storage cleared after it.
 */
async function resetToFreshInstall(): Promise<void> {
  await secureWipeAllWalletData()
  await useAuthStore.getState().clearPin()
  clearAllStorage()
  useSettingsStore.setState({
    brantaClearnetLogoAllowed: false,
    brantaLabelSyncEnabled: false,
    brantaLookupMode: DEFAULT_BRANTA_LOOKUP_MODE,
    brantaLookupWarningDismissed: false,
    currencyUnit: 'sats',
    mnemonicWordList: DEFAULT_WORD_LIST,
    showWarning: true,
    skipSeedConfirmation: true,
    useZeroPadding: false
  })
  resetBrantaLookupPermits()
  resetBrantaLogoConsent()
  useAuthStore.setState({
    duressPinEnabled: false,
    firstTime: true,
    justUnlocked: false,
    lockDeltaTime: DEFAULT_LOCK_DELTA_TIME_SECONDS,
    lockTriggered: false,
    pageHistory: [],
    pinLockedUntil: 0,
    pinMaxTries: DEFAULT_PIN_MAX_TRIES,
    pinTries: 0,
    pinTriesPolicy: 'wipe',
    requiresAuth: false,
    skipPin: false
  })
}

export { resetToFreshInstall }
