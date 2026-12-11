import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { MempoolOracle } from '@/api/blockchain'
import { getLocalLatestPrices } from '@/api/localPrices'
import { MS_PER_SECOND } from '@/constants/time'
import { mmkvStorage } from '@/storage/mmkv'
import { getFiatPriceApiUrl, useSettingsStore } from '@/store/settings'
import type { Currency, Prices } from '@/types/models/Blockchain'
import { satsToFiat } from '@/utils/fiat'

const EMPTY_PRICES: Prices = {
  AUD: 0,
  CAD: 0,
  CHF: 0,
  EUR: 0,
  GBP: 0,
  JPY: 0,
  USD: 0
}

export type PriceSource = 'remote' | 'local' | 'none'

type PriceState = {
  prices: Prices
  fiatCurrency: Currency
  /** Price in the current fiat currency */
  btcPrice: number
  priceFetchedAtSec: number | null
  priceSource: PriceSource
  pricesSource: PriceSource
  priceProviderUrl: string | null
}

type PriceAction = {
  satsToFiat: (sats: number, btcPrice?: number) => number
  setFiatCurrency: (currency: Currency) => void
  fetchPrices: (mempoolUrl: string) => Promise<void>
  resetCurrentPrices: () => void
}

const usePriceStore = create<PriceState & PriceAction>()(
  persist(
    (set, get) => ({
      btcPrice: 0,
      fetchPrices: async (mempoolUrl: string) => {
        const { fetchCurrentPrices } = useSettingsStore.getState()
        if (!fetchCurrentPrices) {
          return
        }
        try {
          const oracle = new MempoolOracle(mempoolUrl)
          const prices = await oracle.getPrices()
          const { fiatCurrency } = get()
          const btcPrice = prices[fiatCurrency] ?? 0
          set({
            btcPrice,
            priceFetchedAtSec: Math.floor(Date.now() / MS_PER_SECOND),
            priceProviderUrl: mempoolUrl,
            priceSource: btcPrice > 0 ? 'remote' : 'none',
            prices,
            pricesSource: 'remote'
          })
        } catch {
          if (get().btcPrice > 0) {
            return
          }
          const localPrices = getLocalLatestPrices()
          const { fiatCurrency } = get()
          const btcPrice = localPrices[fiatCurrency]
          if (btcPrice === undefined) {
            set({
              priceFetchedAtSec: null,
              priceProviderUrl: null,
              priceSource: 'none',
              pricesSource: 'none'
            })
            return
          }
          set({
            btcPrice,
            priceFetchedAtSec: null,
            priceProviderUrl: null,
            priceSource: 'local',
            prices: { ...EMPTY_PRICES, ...localPrices },
            pricesSource: 'local'
          })
        }
      },
      fiatCurrency: 'USD',
      priceFetchedAtSec: null,
      priceProviderUrl: null,
      priceSource: 'none',
      prices: { ...EMPTY_PRICES },
      pricesSource: 'none',
      resetCurrentPrices: () => {
        set({
          btcPrice: 0,
          priceFetchedAtSec: null,
          priceProviderUrl: null,
          priceSource: 'none',
          prices: { ...EMPTY_PRICES },
          pricesSource: 'none'
        })
      },
      satsToFiat: (sats, btcPrice = 0) =>
        satsToFiat(
          sats,
          btcPrice || get().btcPrice,
          useSettingsStore.getState().fetchCurrentPrices
        ),
      setFiatCurrency: (currency: Currency) => {
        const { fetchCurrentPrices } = useSettingsStore.getState()
        if (!fetchCurrentPrices) {
          set({
            btcPrice: 0,
            fiatCurrency: currency,
            priceFetchedAtSec: null,
            priceSource: 'none'
          })
          return
        }
        const { prices } = get()
        const nextPrice = prices[currency] ?? 0
        set((state) => ({
          btcPrice: nextPrice,
          fiatCurrency: currency,
          priceSource: nextPrice > 0 ? state.pricesSource : 'none'
        }))
      }
    }),
    {
      name: 'price-store',
      partialize: (state) => ({ fiatCurrency: state.fiatCurrency }),
      storage: createJSONStorage(() => mmkvStorage),
      version: 0
    }
  )
)

useSettingsStore.subscribe((state, prevState) => {
  if (prevState.fetchCurrentPrices && !state.fetchCurrentPrices) {
    usePriceStore.getState().resetCurrentPrices()
    return
  }

  if (!prevState.fetchCurrentPrices && state.fetchCurrentPrices) {
    void usePriceStore.getState().fetchPrices(getFiatPriceApiUrl())
  }

  if (!prevState.fetchHistoricalPrices && state.fetchHistoricalPrices) {
    void backfillFromSettings()
  }

  if (
    !prevState.fetchHistoricalPricesFromNetwork &&
    state.fetchHistoricalPricesFromNetwork &&
    state.fetchHistoricalPrices
  ) {
    void backfillFromSettings()
  }
})

async function backfillFromSettings() {
  try {
    const { backfillHistoricalPrices } =
      await import('@/utils/historicalPrices')
    await backfillHistoricalPrices()
  } catch {
    // Non-fatal — user can pull-to-refresh to retry via sync.
  }
}

export { usePriceStore }
