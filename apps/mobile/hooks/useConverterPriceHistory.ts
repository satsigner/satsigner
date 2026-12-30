import { useQuery } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import { MempoolOracle } from '@/api/blockchain'
import { getLocalPriceSeries } from '@/api/localPrices'
import { usePriceStore } from '@/store/price'
import { getFiatPriceApiUrl, useSettingsStore } from '@/store/settings'
import type {
  ConverterPriceChartInterval,
  ConverterPriceChartSource
} from '@/types/ui/dashboard'
import {
  buildPriceChartData,
  getRemoteProviderLabel,
  sliceSeriesByInterval
} from '@/utils/converterPriceChart'
import {
  retryExplorerQuery,
  withExplorerTimeout
} from '@/utils/explorerTimeout'
import { time } from '@/utils/time'

const REMOTE_INTERVAL: ConverterPriceChartInterval = '1D'

type UseConverterPriceHistoryOptions = {
  interval: ConverterPriceChartInterval
  fetchRemoteSeries?: boolean
}

export function useConverterPriceHistory({
  interval,
  fetchRemoteSeries = false
}: UseConverterPriceHistoryOptions) {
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
  const apiUrl = useSettingsStore(getFiatPriceApiUrl)

  const effectivePrice = fetchCurrentPrices ? btcPrice : 0
  const priceSource: ConverterPriceChartSource =
    effectivePrice > 0 ? storePriceSource : 'none'
  const remoteProviderLabel = getRemoteProviderLabel(priceProviderUrl ?? apiUrl)

  // The bundled history is private; the network one needs its own opt-in.
  const usesRemoteSeries =
    fetchRemoteSeries &&
    fetchHistoricalPrices &&
    fetchHistoricalPricesFromNetwork &&
    interval === REMOTE_INTERVAL

  const remoteQuery = useQuery({
    enabled: usesRemoteSeries,
    queryFn: async () => {
      const oracle = new MempoolOracle(apiUrl)
      const series = await withExplorerTimeout(
        oracle.getHistoricalPriceSeries(fiatCurrency),
        oracle.baseUrl
      )
      // The API always sends its whole history, which starts in 2010.
      return sliceSeriesByInterval(series, REMOTE_INTERVAL)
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
    priceSource,
    remoteProviderLabel,
    remoteSeries: usesRemoteSeries ? remoteQuery.data : undefined
  })

  return {
    btcPrice: effectivePrice,
    chart,
    fetchCurrentPrices,
    fetchHistoricalPrices,
    fiatCurrency,
    isLoadingRemote: usesRemoteSeries && remoteQuery.isFetching,
    priceSource,
    privacyMode,
    remoteProviderLabel
  }
}
