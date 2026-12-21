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

type PendingUtxoSpend = {
  utxo: Utxo
  draftSigned: boolean
}

export function useUtxoSpend(accountId: string) {
  const account = useAccountsStore((state) =>
    state.accounts.find((entry) => entry.id === accountId)
  )
  const [pendingSpend, setPendingSpend] = useState<PendingUtxoSpend>()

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
    if (!utxoSpendDiscardsDraft(builder, accountId, utxo)) {
      spend(utxo)
      return
    }
    setPendingSpend({
      draftSigned: builder.drafts[accountId]?.signedTx !== undefined,
      utxo
    })
  }

  function confirmSpend() {
    if (!pendingSpend) {
      return
    }
    setPendingSpend(undefined)
    spend(pendingSpend.utxo)
  }

  function cancelSpend() {
    setPendingSpend(undefined)
  }

  return {
    cancelSpend,
    confirmSpend,
    confirmingSpend: pendingSpend !== undefined,
    draftSigned: pendingSpend?.draftSigned ?? false,
    requestSpend
  }
}
