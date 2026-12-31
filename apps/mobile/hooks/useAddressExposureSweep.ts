import { useState } from 'react'
import { toast } from 'sonner-native'

import { useAccount } from '@/hooks/useAccount'
import { t } from '@/locales'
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
  const account = useAccount(accountId)
  const draftInProgress = useTransactionBuilderStore((state) =>
    hasUnfinishedDraft(state, accountId)
  )
  const [pendingSweep, setPendingSweep] = useState<PendingExposureSweep>()

  function sweep(utxos: Utxo[]) {
    if (!account) {
      return
    }
    const started = startExposureSweep({
      account,
      label: t('address.exposure.sweepLabel'),
      utxos
    })
    if (!started) {
      toast.error(t('address.exposure.sweepUnavailable'))
    }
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
