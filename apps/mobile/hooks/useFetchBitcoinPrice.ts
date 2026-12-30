import { useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { useAutoConnection } from '@/hooks/useAutoConnection'
import { useFiatData } from '@/hooks/useFiatData'
import { usePriceStore } from '@/store/price'

export function useFetchBitcoinPrice() {
  const isAuto = useAutoConnection()
  const { fiatPriceApiUrl, showCurrentFiat } = useFiatData()
  const [fetchPrices, fiatCurrency] = usePriceStore(
    useShallow((state) => [state.fetchPrices, state.fiatCurrency])
  )

  useEffect(() => {
    if (!isAuto || !showCurrentFiat) {
      return
    }
    fetchPrices(fiatPriceApiUrl)
  }, [fetchPrices, fiatCurrency, fiatPriceApiUrl, isAuto, showCurrentFiat])
}
