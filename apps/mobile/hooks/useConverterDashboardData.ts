import { useShallow } from 'zustand/react/shallow'

import { SATS_PER_BITCOIN } from '@/constants/btc'
import { useBlockchainStore } from '@/store/blockchain'
import { useEnergyStore } from '@/store/energy'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import type { ConverterDashboardData } from '@/types/ui/dashboard'
import { computeHalvingSnapshot } from '@/utils/dashboardData'

const QUICK_PRESETS = [
  { label: '10k sats', sats: 10_000 },
  { label: '100k sats', sats: 100_000 },
  { label: '1M sats', sats: 1_000_000 },
  { label: '0.1 BTC', sats: 10_000_000 }
]

export function useConverterDashboardData(): ConverterDashboardData {
  const [btcPrice, fiatCurrency] = usePriceStore(
    useShallow((state) => [state.btcPrice, state.fiatCurrency])
  )
  const fetchCurrentPrices = useSettingsStore(
    (state) => state.fetchCurrentPrices
  )
  const [rpcUrl, miningAddress, opReturnContent] = useEnergyStore(
    useShallow((state) => [
      state.rpcUrl,
      state.miningAddress,
      state.opReturnContent
    ])
  )
  const lastKnownBlockHeight = useBlockchainStore(
    (state) => state.lastKnownBlockHeight
  )

  const blockHeight = lastKnownBlockHeight > 0 ? lastKnownBlockHeight : null
  const halving = computeHalvingSnapshot(blockHeight)
  const effectivePrice = fetchCurrentPrices ? btcPrice : 0
  const satsPerFiatUnit =
    effectivePrice > 0 ? Math.round(SATS_PER_BITCOIN / effectivePrice) : 0

  return {
    blockHeight,
    btcPrice: effectivePrice,
    energy: {
      configured: Boolean(rpcUrl.trim() || miningAddress.trim()),
      miningAddress,
      opReturnContent,
      rpcUrl
    },
    fetchCurrentPrices,
    fiatCurrency,
    halvingRemainingBlocks: halving.remainingBlocks,
    quickPresets: QUICK_PRESETS,
    satsPerFiatUnit
  }
}
