import { router } from 'expo-router'
import { useState } from 'react'
import { toast } from 'sonner-native'

import { t } from '@/locales'
import { startUtxoSpend } from '@/services/transactionBuilderPrefill'
import { useAccountsStore } from '@/store/accounts'
import {
  useTransactionBuilderStore,
  utxoSpendDiscardsDraft
} from '@/store/transactionBuilder'
import type { Utxo } from '@/types/models/Utxo'

export function useUtxoSpend(accountId: string) {
  const account = useAccountsStore((state) =>
    state.accounts.find((entry) => entry.id === accountId)
  )
  const [pendingUtxo, setPendingUtxo] = useState<Utxo>()

  function spend(utxo: Utxo) {
    if (!account) {
      return
    }
    if (!startUtxoSpend(account, utxo)) {
      toast.error(t('utxo.spendUnavailable'))
      return
    }
    router.navigate(
      `/signer/bitcoin/account/${account.id}/signAndSend/ioPreview`
    )
  }

  function requestSpend(utxo: Utxo) {
    const builder = useTransactionBuilderStore.getState()
    if (utxoSpendDiscardsDraft(builder, accountId, utxo)) {
      setPendingUtxo(utxo)
      return
    }
    spend(utxo)
  }

  function confirmSpend() {
    if (!pendingUtxo) {
      return
    }
    setPendingUtxo(undefined)
    spend(pendingUtxo)
  }

  function cancelSpend() {
    setPendingUtxo(undefined)
  }

  return {
    cancelSpend,
    confirmSpend,
    confirmingSpend: pendingUtxo !== undefined,
    requestSpend
  }
}
