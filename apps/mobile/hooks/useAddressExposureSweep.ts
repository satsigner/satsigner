import { useState } from 'react'

import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import {
  hasUnfinishedDraft,
  useTransactionBuilderStore
} from '@/store/transactionBuilder'
import type { Utxo } from '@/types/models/Utxo'
import type { ExposureSweepConfirmation } from '@/utils/exposureSweep'
import {
  needsExposureSweepConfirmation,
  startExposureSweep
} from '@/utils/exposureSweep'

type PendingExposureSweep = ExposureSweepConfirmation & {
  utxos: Utxo[]
}

export function useAddressExposureSweep(accountId: string) {
  const account = useAccountsStore((state) =>
    state.accounts.find((entry) => entry.id === accountId)
  )
  const draftInProgress = useTransactionBuilderStore((state) =>
    hasUnfinishedDraft(state, accountId)
  )
  const [pendingSweep, setPendingSweep] = useState<PendingExposureSweep>()

  function sweep(utxos: Utxo[]) {
    if (!account) {
      return
    }
    startExposureSweep({
      account,
      label: t('address.exposure.sweepLabel'),
      utxos
    })
  }

  function requestSweep(utxos: Utxo[], labels: string[] = []) {
    const pending = { discardsDraft: draftInProgress, labels, utxos }
    if (!needsExposureSweepConfirmation(pending)) {
      sweep(utxos)
      return
    }
    setPendingSweep(pending)
  }

  function confirmSweep() {
    if (!pendingSweep) {
      return
    }
    setPendingSweep(undefined)
    sweep(pendingSweep.utxos)
  }

  function cancelSweep() {
    setPendingSweep(undefined)
  }

  return { cancelSweep, confirmSweep, pendingSweep, requestSweep }
}
