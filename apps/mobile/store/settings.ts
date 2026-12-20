import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { DEFAULT_FIAT_PRICE_API_URL } from '@/constants/fiatPriceApi'
import { DEFAULT_LOCAL_LLM_MODEL_ID } from '@/constants/localLlm'
import {
  PAYJOIN_DEFAULT_COORDINATION_MODE,
  PAYJOIN_SESSION_TTL_MS
} from '@/constants/payjoin'
import { mmkvStorage } from '@/storage/mmkv'
import { DEFAULT_WORD_LIST } from '@/types/bips/39'
import type { WordListName } from '@/types/bips/39'
import type { AutoSelectUtxosAlgorithm } from '@/types/models/AutoSelectUtxos'
import type { BrantaLookupMode } from '@/types/models/Branta'
import type { PayjoinCoordinationMode, PayjoinSettings } from '@/types/payjoin'
import type { ExplorerNetwork, TabViewMode } from '@/types/ui/dashboard'
import type { CurrencyUnit } from '@/types/ui/displayPreferences'
import {
  DEFAULT_BRANTA_LOOKUP_MODE,
  normalizeBrantaLookupMode
} from '@/utils/brantaLookupMode'
import { normalizeFiatPriceApiUrl } from '@/utils/fiat'
import { isRecord } from '@/utils/object'
import {
  hasCustomPayjoinDirectoryUrl,
  normalizePayjoinCoordinationMode,
  resolvePayjoinDirectoryUrl
} from '@/utils/payjoinMode'
import { normalizePayjoinSessionTtlMs } from '@/utils/payjoinTtl'

type FiatPriceProvider = 'custom' | 'mempool'

type SettingsState = {
  /** When true, clearnet payee logos load without asking again. Off by default. */
  brantaClearnetLogoAllowed: boolean
  /** When true, payee names are written into transaction, output, and change labels. */
  brantaLabelSyncEnabled: boolean
  /** Off until the user picks a lookup mode. */
  brantaLookupMode: BrantaLookupMode
  /** When true, the third-party lookup warning is skipped. Off by default. */
  brantaLookupWarningDismissed: boolean
  mnemonicWordList: WordListName
  useZeroPadding: boolean
  currencyUnit: CurrencyUnit
  showWarning: boolean
  skipSeedConfirmation: boolean
  privacyMode: boolean
  reopenLastScreen: boolean
  /** When true, on-device Bitcoin LLM runtime (llama.rn) is opt-in enabled. Off by default. */
  localLlmEnabled: boolean
  /** Selected catalog model ID for on-device Bitcoin intelligence. */
  localLlmModelId: string
  /** When true, Payjoin coordination is available at all (master kill switch). */
  payjoinEnabled: boolean
  /** Directory (network) vs Manual (offline out-of-band) coordination. */
  payjoinCoordinationMode: PayjoinCoordinationMode
  /** Custom Payjoin directory URL (Directory mode only); empty uses the default. */
  payjoinDirectoryUrl: string
  /** Receiver/sender session TTL in ms (1 / 5 / 10 minute presets). */
  payjoinSessionTtlMs: number
  fetchCurrentPrices: boolean
  fetchHistoricalPrices: boolean
  fetchHistoricalPricesFromNetwork: boolean
  fiatPriceApiUrl: string
  fiatPriceProvider: FiatPriceProvider
  defaultAutoSelectUtxos: AutoSelectUtxosAlgorithm
  /** Treat Taproot (P2TR) outputs as exposed public keys under a quantum threat model. */
  flagTaprootExposure: boolean
  tabViewMode: TabViewMode
  explorerNetwork: ExplorerNetwork
}

type SettingsAction = {
  setBrantaClearnetLogoAllowed: (
    brantaClearnetLogoAllowed: SettingsState['brantaClearnetLogoAllowed']
  ) => void
  setBrantaLabelSyncEnabled: (
    brantaLabelSyncEnabled: SettingsState['brantaLabelSyncEnabled']
  ) => void
  setBrantaLookupMode: (
    brantaLookupMode: SettingsState['brantaLookupMode']
  ) => void
  setBrantaLookupWarningDismissed: (
    brantaLookupWarningDismissed: SettingsState['brantaLookupWarningDismissed']
  ) => void
  setLocalLlmEnabled: (
    localLlmEnabled: SettingsState['localLlmEnabled']
  ) => void
  setLocalLlmModelId: (
    localLlmModelId: SettingsState['localLlmModelId']
  ) => void
  setCurrencyUnit: (currencyUnit: SettingsState['currencyUnit']) => void
  setUseZeroPadding: (useZeroPadding: SettingsState['useZeroPadding']) => void
  setShowWarning: (showWarning: SettingsState['showWarning']) => void
  setSkipSeedConfirmation: (skip: SettingsState['skipSeedConfirmation']) => void
  setMnemonicWordList: (wordList: SettingsState['mnemonicWordList']) => void
  setFetchCurrentPrices: (
    fetchCurrentPrices: SettingsState['fetchCurrentPrices']
  ) => void
  setFetchHistoricalPrices: (
    fetchHistoricalPrices: SettingsState['fetchHistoricalPrices']
  ) => void
  setFetchHistoricalPricesFromNetwork: (
    fetchHistoricalPricesFromNetwork: SettingsState['fetchHistoricalPricesFromNetwork']
  ) => void
  setFiatPriceApiUrl: (
    fiatPriceApiUrl: SettingsState['fiatPriceApiUrl']
  ) => void
  setFiatPriceProvider: (
    fiatPriceProvider: SettingsState['fiatPriceProvider']
  ) => void
  setDefaultAutoSelectUtxos: (
    algorithm: SettingsState['defaultAutoSelectUtxos']
  ) => void
  setFlagTaprootExposure: (
    flagTaprootExposure: SettingsState['flagTaprootExposure']
  ) => void
  setPayjoinEnabled: (payjoinEnabled: SettingsState['payjoinEnabled']) => void
  setPayjoinCoordinationMode: (
    payjoinCoordinationMode: SettingsState['payjoinCoordinationMode']
  ) => void
  setPayjoinDirectoryUrl: (
    payjoinDirectoryUrl: SettingsState['payjoinDirectoryUrl']
  ) => void
  setPayjoinSessionTtlMs: (
    payjoinSessionTtlMs: SettingsState['payjoinSessionTtlMs']
  ) => void
  setReopenLastScreen: (
    reopenLastScreen: SettingsState['reopenLastScreen']
  ) => void
  setTabViewMode: (tabViewMode: TabViewMode) => void
  setExplorerNetwork: (explorerNetwork: ExplorerNetwork) => void
  togglePrivacyMode: () => void
  toggleTabViewMode: () => void
}

function normalizeExplorerNetwork(value: unknown): ExplorerNetwork {
  return value === 'signet' ? 'signet' : 'bitcoin'
}

function normalizeTabViewMode(value: unknown): TabViewMode {
  return value === 'list' ? 'list' : 'dashboard'
}

function migrateFiatPriceSettings(
  persisted: Record<string, unknown> | undefined,
  merged: SettingsState & SettingsAction
) {
  if (!persisted || 'fiatPriceProvider' in persisted) {
    return merged
  }

  const legacyUrl = normalizeFiatPriceApiUrl(
    typeof persisted.fiatPriceApiUrl === 'string'
      ? persisted.fiatPriceApiUrl
      : ''
  )

  if (legacyUrl && legacyUrl !== DEFAULT_FIAT_PRICE_API_URL) {
    merged.fiatPriceProvider = 'custom'
    merged.fiatPriceApiUrl = legacyUrl
  } else {
    merged.fiatPriceProvider = 'mempool'
    merged.fiatPriceApiUrl = ''
  }

  return merged
}

const useSettingsStore = create<SettingsState & SettingsAction>()(
  persist(
    (set) => ({
      brantaClearnetLogoAllowed: false,
      brantaLabelSyncEnabled: false,
      brantaLookupMode: DEFAULT_BRANTA_LOOKUP_MODE,
      brantaLookupWarningDismissed: false,
      currencyUnit: 'sats',
      defaultAutoSelectUtxos: 'privacy',
      explorerNetwork: 'bitcoin',
      fetchCurrentPrices: true,
      fetchHistoricalPrices: false,
      fetchHistoricalPricesFromNetwork: false,
      fiatPriceApiUrl: '',
      fiatPriceProvider: 'mempool',
      flagTaprootExposure: false,
      localLlmEnabled: false,
      localLlmModelId: DEFAULT_LOCAL_LLM_MODEL_ID,
      mnemonicWordList: DEFAULT_WORD_LIST,
      payjoinCoordinationMode: PAYJOIN_DEFAULT_COORDINATION_MODE,
      payjoinDirectoryUrl: '',
      payjoinEnabled: true,
      payjoinSessionTtlMs: PAYJOIN_SESSION_TTL_MS,
      privacyMode: false,
      reopenLastScreen: true,
      setBrantaClearnetLogoAllowed: (brantaClearnetLogoAllowed) => {
        set({ brantaClearnetLogoAllowed })
      },
      setBrantaLabelSyncEnabled: (brantaLabelSyncEnabled) => {
        set({ brantaLabelSyncEnabled })
      },
      setBrantaLookupMode: (brantaLookupMode) => {
        set({ brantaLookupMode })
      },
      setBrantaLookupWarningDismissed: (brantaLookupWarningDismissed) => {
        set({ brantaLookupWarningDismissed })
      },
      setCurrencyUnit: (currencyUnit) => {
        set({ currencyUnit })
      },
      setDefaultAutoSelectUtxos: (defaultAutoSelectUtxos) => {
        set({ defaultAutoSelectUtxos })
      },
      setExplorerNetwork: (explorerNetwork) => {
        set({ explorerNetwork })
      },
      setFetchCurrentPrices: (fetchCurrentPrices) => {
        set({ fetchCurrentPrices })
      },
      setFetchHistoricalPrices: (fetchHistoricalPrices) => {
        set(
          fetchHistoricalPrices
            ? { fetchHistoricalPrices }
            : {
                fetchHistoricalPrices: false,
                fetchHistoricalPricesFromNetwork: false
              }
        )
      },
      setFetchHistoricalPricesFromNetwork: (
        fetchHistoricalPricesFromNetwork
      ) => {
        set({ fetchHistoricalPricesFromNetwork })
      },
      setFiatPriceApiUrl: (fiatPriceApiUrl) => {
        set({ fiatPriceApiUrl })
      },
      setFiatPriceProvider: (fiatPriceProvider) => {
        set({ fiatPriceProvider })
      },
      setFlagTaprootExposure: (flagTaprootExposure) => {
        set({ flagTaprootExposure })
      },
      setLocalLlmEnabled: (localLlmEnabled) => {
        set({ localLlmEnabled })
      },
      setLocalLlmModelId: (localLlmModelId) => {
        set({ localLlmModelId })
      },
      setMnemonicWordList: (mnemonicWordList) => {
        set({ mnemonicWordList })
      },
      setPayjoinCoordinationMode: (payjoinCoordinationMode) => {
        set({
          payjoinCoordinationMode: normalizePayjoinCoordinationMode(
            payjoinCoordinationMode
          )
        })
      },
      setPayjoinDirectoryUrl: (payjoinDirectoryUrl) => {
        set({ payjoinDirectoryUrl: payjoinDirectoryUrl.trim() })
      },
      setPayjoinEnabled: (payjoinEnabled) => {
        set({ payjoinEnabled })
      },
      setPayjoinSessionTtlMs: (payjoinSessionTtlMs) => {
        set({
          payjoinSessionTtlMs: normalizePayjoinSessionTtlMs(payjoinSessionTtlMs)
        })
      },
      setReopenLastScreen: (reopenLastScreen) => {
        set({ reopenLastScreen })
      },
      setShowWarning: (showWarning) => {
        set({ showWarning })
      },
      setSkipSeedConfirmation: (skipSeedConfirmation) => {
        set({ skipSeedConfirmation })
      },
      setTabViewMode: (tabViewMode) => {
        set({ tabViewMode })
      },
      setUseZeroPadding: (useZeroPadding) => {
        set({ useZeroPadding })
      },
      showWarning: true,
      skipSeedConfirmation: true,
      tabViewMode: 'dashboard',
      togglePrivacyMode: () =>
        set((state) => ({ privacyMode: !state.privacyMode })),
      toggleTabViewMode: () =>
        set((state) => ({
          tabViewMode: state.tabViewMode === 'dashboard' ? 'list' : 'dashboard'
        })),
      useZeroPadding: false
    }),
    {
      merge: (persistedState, currentState) => {
        const persisted = isRecord(persistedState) ? persistedState : undefined
        const merged = migrateFiatPriceSettings(persisted, {
          ...currentState,
          ...persisted
        })
        merged.payjoinSessionTtlMs = normalizePayjoinSessionTtlMs(
          merged.payjoinSessionTtlMs
        )
        merged.payjoinCoordinationMode = normalizePayjoinCoordinationMode(
          merged.payjoinCoordinationMode
        )
        merged.brantaLookupMode = normalizeBrantaLookupMode(
          merged.brantaLookupMode
        )
        merged.tabViewMode = normalizeTabViewMode(merged.tabViewMode)
        merged.explorerNetwork = normalizeExplorerNetwork(
          merged.explorerNetwork
        )
        return merged
      },
      name: 'settings-store',
      storage: createJSONStorage(() => mmkvStorage),
      version: 0
    }
  )
)

export { migrateFiatPriceSettings, useSettingsStore }

/** Current payjoin settings, read once, for `PayjoinDeps`. */
function getPayjoinSettings(): PayjoinSettings {
  const { payjoinDirectoryUrl, payjoinSessionTtlMs } =
    useSettingsStore.getState()
  return {
    directoryUrl: resolvePayjoinDirectoryUrl(payjoinDirectoryUrl),
    hasCustomDirectory: hasCustomPayjoinDirectoryUrl(payjoinDirectoryUrl),
    sessionTtlMs: normalizePayjoinSessionTtlMs(payjoinSessionTtlMs)
  }
}

function getFiatPriceApiUrl() {
  const { fiatPriceApiUrl, fiatPriceProvider } = useSettingsStore.getState()
  if (fiatPriceProvider !== 'custom') {
    return DEFAULT_FIAT_PRICE_API_URL
  }
  return normalizeFiatPriceApiUrl(fiatPriceApiUrl) || DEFAULT_FIAT_PRICE_API_URL
}

export { getFiatPriceApiUrl, getPayjoinSettings }
