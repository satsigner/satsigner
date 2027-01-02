import { useShallow } from 'zustand/react/shallow'

import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useChartSettingStore } from '@/store/chartSettings'
import type { HistoryChartDisplay } from '@/types/ui/historyChart'
import { historyChartPriceCloses } from '@/utils/historyChart'

/** Display preferences, toggles and price closes for `SSHistoryChart`. */
export function useHistoryChartDisplay(): HistoryChartDisplay {
  const {
    btcPrice,
    currencyUnit,
    fiatCurrency,
    fiatEnabled,
    historicalFiatEnabled,
    privacyMode,
    useZeroPadding
  } = useDisplayPreferences()
  const [
    lockZoomToXAxis,
    showAmount,
    showFiatAtTxTime,
    showFiatOnChart,
    showFiatPercentageChange,
    showHistoricalFiatLine,
    showLabel,
    showOutputField,
    showTransactionInfo
  ] = useChartSettingStore(
    useShallow((state) => [
      state.lockZoomToXAxis,
      state.showAmount,
      state.showFiatAtTxTime,
      state.showFiatOnChart,
      state.showFiatPercentageChange,
      state.showHistoricalFiatLine,
      state.showLabel,
      state.showOutputField,
      state.showTransactionInfo
    ])
  )

  return {
    btcPrice,
    currencyUnit,
    fiatCurrency,
    fiatEnabled,
    historicalFiatEnabled,
    lockZoomToXAxis,
    priceCloses: historyChartPriceCloses({
      fiatCurrency,
      fiatEnabled,
      historicalFiatEnabled,
      showHistoricalFiatLine
    }),
    privacyMode,
    showAmount,
    showFiatAtTxTime,
    showFiatOnChart,
    showFiatPercentageChange,
    showHistoricalFiatLine,
    showLabel,
    showOutputField,
    showTransactionInfo,
    useZeroPadding
  }
}
