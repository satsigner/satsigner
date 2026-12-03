import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { DEFAULT_FIAT_PRICE_API_URL } from '@/constants/fiatPriceApi'
import {
  PAYJOIN_DEFAULT_COORDINATION_MODE,
  PAYJOIN_SESSION_TTL_MS
} from '@/constants/payjoin'
import { mmkvStorage } from '@/storage/mmkv'
import { DEFAULT_WORD_LIST } from '@/types/bips/39'
import type { WordListName } from '@/types/bips/39'
import type { AutoSelectUtxosAlgorithm } from '@/types/models/AutoSelectUtxos'
import type { PayjoinCoordinationMode, PayjoinSettings } from '@/types/payjoin'
import type {
  DashboardSection,
  TabViewMode,
  TabViewModes
} from '@/types/ui/dashboard'
import type { CurrencyUnit } from '@/types/ui/displayPreferences'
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
  mnemonicWordList: WordListName
  useZeroPadding: boolean
  currencyUnit: CurrencyUnit
  showWarning: boolean
  skipSeedConfirmation: boolean
  privacyMode: boolean
  reopenLastScreen: boolean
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
  tabViewModes: TabViewModes
}

type SettingsAction = {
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
  setTabViewMode: (section: DashboardSection, mode: TabViewMode) => void
  togglePrivacyMode: () => void
  toggleTabViewMode: (section: DashboardSection) => void
}

const DEFAULT_TAB_VIEW_MODES: TabViewModes = {
  converter: 'dashboard',
  explorer: 'dashboard',
  signer: 'dashboard'
}

function normalizeTabViewMode(value: unknown): TabViewMode {
  return value === 'list' ? 'list' : 'dashboard'
}

function normalizeTabViewModes(value: unknown): TabViewModes {
  if (!isRecord(value)) {
    return { ...DEFAULT_TAB_VIEW_MODES }
  }
  return {
    converter: normalizeTabViewMode(value.converter),
    explorer: normalizeTabViewMode(value.explorer),
    signer: normalizeTabViewMode(value.signer)
  }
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
      currencyUnit: 'sats',
      defaultAutoSelectUtxos: 'privacy',
      fetchCurrentPrices: true,
      fetchHistoricalPrices: false,
      fetchHistoricalPricesFromNetwork: false,
      fiatPriceApiUrl: '',
      fiatPriceProvider: 'mempool',
      mnemonicWordList: DEFAULT_WORD_LIST,
      payjoinCoordinationMode: PAYJOIN_DEFAULT_COORDINATION_MODE,
      payjoinDirectoryUrl: '',
      payjoinEnabled: true,
      payjoinSessionTtlMs: PAYJOIN_SESSION_TTL_MS,
      privacyMode: false,
      reopenLastScreen: true,
      setCurrencyUnit: (currencyUnit) => {
        set({ currencyUnit })
      },
      setDefaultAutoSelectUtxos: (defaultAutoSelectUtxos) => {
        set({ defaultAutoSelectUtxos })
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
      setTabViewMode: (section, mode) => {
        set((state) => ({
          tabViewModes: {
            ...state.tabViewModes,
            [section]: mode
          }
        }))
      },
      setUseZeroPadding: (useZeroPadding) => {
        set({ useZeroPadding })
      },
      showWarning: true,
      skipSeedConfirmation: true,
      tabViewModes: { ...DEFAULT_TAB_VIEW_MODES },
      togglePrivacyMode: () =>
        set((state) => ({ privacyMode: !state.privacyMode })),
      toggleTabViewMode: (section) =>
        set((state) => ({
          tabViewModes: {
            ...state.tabViewModes,
            [section]:
              state.tabViewModes[section] === 'dashboard' ? 'list' : 'dashboard'
          }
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
        merged.tabViewModes = normalizeTabViewModes(merged.tabViewModes)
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
