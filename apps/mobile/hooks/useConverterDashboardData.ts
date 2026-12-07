import { useShallow } from 'zustand/react/shallow'

import { SATS_PER_BITCOIN } from '@/constants/btc'
import { CONVERTER_QUICK_PRESETS } from '@/constants/dashboard'
import { MS_PER_SECOND } from '@/constants/time'
import { useChainTip } from '@/hooks/useChainTip'
import { useEnergyStore } from '@/store/energy'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import type { ConverterDashboardData } from '@/types/ui/dashboard'
import { nextHalvingHeight } from '@/utils/bitcoin/consensus'
import { estimateDateForHeight } from '@/utils/bitcoinTime'
import { computeHalvingSnapshot } from '@/utils/dashboardData'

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
  const { height: blockHeight, timestampSec } = useChainTip()
  const halving = computeHalvingSnapshot(blockHeight)
  const nextHalvingTimestampSec =
    blockHeight !== null && timestampSec !== null
      ? estimateDateForHeight(nextHalvingHeight(blockHeight), {
          height: blockHeight,
          timestampSec
        }).getTime() / MS_PER_SECOND
      : null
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
    nextHalvingTimestampSec,
    quickPresets: CONVERTER_QUICK_PRESETS,
    satsPerFiatUnit
  }
}
