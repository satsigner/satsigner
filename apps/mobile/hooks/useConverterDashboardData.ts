import { useShallow } from 'zustand/react/shallow'

import { getLocalPriceSeries } from '@/api/localPrices'
import { SATS_PER_BITCOIN } from '@/constants/btc'
import { CONVERTER_QUICK_PRESETS } from '@/constants/dashboard'
import { MS_PER_SECOND } from '@/constants/time'
import { useChainTip } from '@/hooks/useChainTip'
import { t } from '@/locales'
import { useEnergyStore } from '@/store/energy'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import type {
  ConverterDashboardData,
  ConverterPriceChartInterval,
  ConverterPriceChartSource
} from '@/types/ui/dashboard'
import { nextHalvingHeight } from '@/utils/bitcoin/consensus'
import { estimateDateForHeight } from '@/utils/bitcoinTime'
import {
  buildPriceChartData,
  DEFAULT_CONVERTER_CHART_INTERVAL,
  getRemoteProviderLabel
} from '@/utils/converterPriceChart'
import { computeHalvingSnapshot } from '@/utils/dashboardData'

export function useConverterDashboardData(
  chartInterval: ConverterPriceChartInterval = DEFAULT_CONVERTER_CHART_INTERVAL
): ConverterDashboardData {
  const [
    btcPrice,
    fiatCurrency,
    priceFetchedAtSec,
    storePriceSource,
    priceProviderUrl
  ] = usePriceStore(
    useShallow((state) => [
      state.btcPrice,
      state.fiatCurrency,
      state.priceFetchedAtSec,
      state.priceSource,
      state.priceProviderUrl
    ])
  )
  const [fetchCurrentPrices, fetchHistoricalPrices, privacyMode] =
    useSettingsStore(
      useShallow((state) => [
        state.fetchCurrentPrices,
        state.fetchHistoricalPrices,
        state.privacyMode
      ])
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
  const effectiveSource: ConverterPriceChartSource =
    effectivePrice > 0 ? storePriceSource : 'none'
  const remoteProviderLabel = getRemoteProviderLabel(priceProviderUrl)
  const priceSourceLabel =
    effectiveSource === 'remote'
      ? remoteProviderLabel
      : effectiveSource === 'local'
        ? t('dashboard.converter.sourceLocalBundle')
        : ''
  const satsPerFiatUnit =
    effectivePrice > 0 ? SATS_PER_BITCOIN / effectivePrice : 0

  const localSeries = fetchHistoricalPrices
    ? getLocalPriceSeries(fiatCurrency)
    : []
  const priceChart = buildPriceChartData({
    btcPrice: effectivePrice,
    fetchCurrentPrices,
    fetchHistoricalPrices,
    interval: chartInterval,
    localSeries,
    priceFetchedAtSec,
    priceSource: effectiveSource,
    remoteProviderLabel
  })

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
    halvingProgressPercent: halving.progressPercent,
    halvingRemainingBlocks: halving.remainingBlocks,
    nextHalvingTimestampSec,
    priceChart,
    priceSource: effectiveSource,
    priceSourceLabel,
    privacyMode,
    quickPresets: CONVERTER_QUICK_PRESETS,
    satsPerFiatUnit
  }
}
