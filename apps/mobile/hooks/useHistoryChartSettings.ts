import { useShallow } from 'zustand/react/shallow'

import {
  type ChartSettingState,
  useChartSettingStore
} from '@/store/chartSettings'

export type HistoryChartSettings = Omit<
  ChartSettingState,
  'showTransactionFlowChart' | 'showUtxoFlowChart'
>

/** History chart toggles, for screens to pass down to `SSHistoryChart`. */
export function useHistoryChartSettings(): HistoryChartSettings {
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
    lockZoomToXAxis,
    showAmount,
    showFiatAtTxTime,
    showFiatOnChart,
    showFiatPercentageChange,
    showHistoricalFiatLine,
    showLabel,
    showOutputField,
    showTransactionInfo
  }
}
