import type { StoreApi } from 'zustand'

import { resetBrantaLookupPermits } from '@/api/branta'
import { clearAllStorage } from '@/storage/mmkv'
import { useAuthStore } from '@/store/auth'
import { useBlockchainStore } from '@/store/blockchain'
import { useChartSettingStore } from '@/store/chartSettings'
import { useDevConsoleStore } from '@/store/devConsole'
import { useEnergyStore } from '@/store/energy'
import { useNetworkLogSettingsStore } from '@/store/networkLogSettings'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import { useWorldClockStore } from '@/store/worldClock'
import { resetBrantaLogoConsent } from '@/utils/brantaLogoConsent'
import { secureWipeAllWalletData } from '@/utils/secureWipe'

function resetStore<T>(
  store: Pick<StoreApi<T>, 'getInitialState' | 'setState'>
) {
  store.setState(store.getInitialState(), true)
}

/**
 * Erases all wallets, identities, secrets and settings. The wipe comes first:
 * a failed one leaves its retry list in the storage cleared after it. The
 * stores still hold the old settings in memory and would save them again.
 */
async function resetToFreshInstall(): Promise<void> {
  await secureWipeAllWalletData()
  await useAuthStore.getState().clearPin()
  clearAllStorage()
  resetStore(useBlockchainStore)
  resetStore(useChartSettingStore)
  resetStore(useDevConsoleStore)
  resetStore(useEnergyStore)
  resetStore(useNetworkLogSettingsStore)
  resetStore(usePriceStore)
  resetStore(useSettingsStore)
  resetStore(useWorldClockStore)
  resetBrantaLookupPermits()
  resetBrantaLogoConsent()
  resetStore(useAuthStore)
}

export { resetToFreshInstall }
