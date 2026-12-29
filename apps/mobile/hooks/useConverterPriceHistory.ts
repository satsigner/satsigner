import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { MempoolOracle } from '@/api/blockchain'
import { getLocalPriceSeries } from '@/api/localPrices'
import { usePriceStore } from '@/store/price'
import { getFiatPriceApiUrl, useSettingsStore } from '@/store/settings'
import type { Currency } from '@/types/models/Blockchain'
import type {
  ConverterPriceChartData,
  ConverterPriceChartInterval,
  ConverterPriceChartSource
} from '@/types/ui/dashboard'
import {
  buildPriceChartData,
  DEFAULT_CONVERTER_CHART_INTERVAL,
  getRemoteProviderLabel
} from '@/utils/converterPriceChart'
import { retryExplorerQuery, withExplorerTimeout } from '@/utils/explorerTimeout'
import { time } from '@/utils/time'

type UseConverterPriceHistoryOptions = {
  initialInterval?: ConverterPriceChartInterval
  fetchRemoteSeries?: boolean
}

export type ConverterPriceHistoryResult = {
  btcPrice: number
  chart: ConverterPriceChartData
  fetchCurrentPrices: boolean
  fetchHistoricalPrices: boolean
  fiatCurrency: Currency
  interval: ConverterPriceChartInterval
  isLoadingRemote: boolean
  privacyMode: boolean
  setInterval: (interval: ConverterPriceChartInterval) => void
}

export function useConverterPriceHistory({
  initialInterval = DEFAULT_CONVERTER_CHART_INTERVAL,
  fetchRemoteSeries = false
}: UseConverterPriceHistoryOptions = {}): ConverterPriceHistoryResult {
  const [interval, setInterval] =
    useState<ConverterPriceChartInterval>(initialInterval)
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
  const [
    fetchCurrentPrices,
    fetchHistoricalPrices,
    fetchHistoricalPricesFromNetwork,
    privacyMode
  ] = useSettingsStore(
    useShallow((state) => [
      state.fetchCurrentPrices,
      state.fetchHistoricalPrices,
      state.fetchHistoricalPricesFromNetwork,
      state.privacyMode
    ])
  )

  const effectivePrice = fetchCurrentPrices ? btcPrice : 0
  const effectiveSource: ConverterPriceChartSource =
    effectivePrice > 0 ? storePriceSource : 'none'
  const apiUrl = useSettingsStore(getFiatPriceApiUrl)
  const remoteProviderLabel = getRemoteProviderLabel(priceProviderUrl ?? apiUrl)

  // The bundled history is private; the network one needs its own opt-in.
  const usesRemoteSeries =
    fetchRemoteSeries &&
    fetchHistoricalPrices &&
    fetchHistoricalPricesFromNetwork &&
    interval === '1D'

  const remoteQuery = useQuery({
    enabled: usesRemoteSeries,
    queryFn: () => {
      const oracle = new MempoolOracle(apiUrl)
      return withExplorerTimeout(
        oracle.getHistoricalPriceSeries(fiatCurrency),
        oracle.baseUrl
      )
    },
    queryKey: ['converter-price-history-remote', fiatCurrency, apiUrl],
    retry: retryExplorerQuery,
    staleTime: time.minutes(10)
  })

  const localSeries = fetchHistoricalPrices
    ? getLocalPriceSeries(fiatCurrency)
    : []

  const chart = buildPriceChartData({
    btcPrice: effectivePrice,
    fetchCurrentPrices,
    fetchHistoricalPrices,
    interval,
    localSeries,
    priceFetchedAtSec,
    priceSource: effectiveSource,
    remoteProviderLabel,
    remoteSeries: usesRemoteSeries ? remoteQuery.data : undefined
  })

  return {
    btcPrice: effectivePrice,
    chart,
    fetchCurrentPrices,
    fetchHistoricalPrices,
    fiatCurrency,
    interval,
    isLoadingRemote: remoteQuery.isFetching,
    privacyMode,
    setInterval
  }
}
