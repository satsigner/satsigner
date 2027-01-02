import { useShallow } from 'zustand/react/shallow'

import { SATS_PER_BITCOIN } from '@/constants/btc'
import { CONVERTER_QUICK_PRESETS } from '@/constants/dashboard'
import { MS_PER_SECOND } from '@/constants/time'
import { useChainTip } from '@/hooks/useChainTip'
import { useConverterPriceHistory } from '@/hooks/useConverterPriceHistory'
import { t } from '@/locales'
import { useEnergyStore } from '@/store/energy'
import type {
  ConverterDashboardData,
  ConverterPriceChartInterval
} from '@/types/ui/dashboard'
import { nextHalvingHeight } from '@/utils/bitcoin/consensus'
import { estimateDateForHeight } from '@/utils/bitcoinTime'
import { computeHalvingSnapshot } from '@/utils/dashboardData'

export function useConverterDashboardData(
  chartInterval: ConverterPriceChartInterval
): ConverterDashboardData {
  const {
    btcPrice,
    chart,
    fetchCurrentPrices,
    fiatCurrency,
    priceSource,
    privacyMode,
    remoteProviderLabel
  } = useConverterPriceHistory({ interval: chartInterval })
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
  const priceSourceLabel =
    priceSource === 'remote'
      ? remoteProviderLabel
      : priceSource === 'local'
        ? t('dashboard.converter.sourceLocalBundle')
        : ''
  const satsPerFiatUnit = btcPrice > 0 ? SATS_PER_BITCOIN / btcPrice : 0

  return {
    blockHeight,
    btcPrice,
    energy: {
      configured: Boolean(rpcUrl.trim() || miningAddress.trim()),
      miningAddress,
      opReturnContent,
      rpcUrl
    },
    fetchCurrentPrices,
    fiatCurrency,
    halvingProgressPercent: halving.progressPercent,
    halvingRemainingBlocks: halving.remainingBlocks,
    nextHalvingTimestampSec,
    priceChart: chart,
    priceSource,
    priceSourceLabel,
    privacyMode,
    quickPresets: CONVERTER_QUICK_PRESETS,
    satsPerFiatUnit
  }
}
