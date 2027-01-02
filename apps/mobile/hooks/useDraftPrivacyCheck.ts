import { useShallow } from 'zustand/react/shallow'

import { useBlockchainStore } from '@/store/blockchain'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Account } from '@/types/models/Account'
import type { DraftPrivacyCheck } from '@/utils/privacy/draftPrivacy'
import { checkDraftPrivacy } from '@/utils/privacy/draftPrivacy'
import type { RecommendedFees } from '@/utils/privacy/fees'
import type { DraftStatus } from '@/utils/privacy/preBroadcastChecklist'
import {
  estimateBuilderTransactionSize,
  getMultisigSpendPolicy
} from '@/utils/transaction'

type UseDraftPrivacyCheckParams = {
  account: Account | undefined
  status: DraftStatus
}

/**
 * Privacy check of the draft currently in the transaction builder. Advisory
 * only: the caller shows the findings, nothing here can block signing.
 * Returns null while the draft has no inputs or outputs to analyze.
 */
export function useDraftPrivacyCheck({
  account,
  status
}: UseDraftPrivacyCheckParams): DraftPrivacyCheck | null {
  const [inputs, outputs, fee, timeLock, rbf] = useTransactionBuilderStore(
    useShallow((state) => [
      state.inputs,
      state.outputs,
      state.fee,
      state.timeLock,
      state.rbf
    ])
  )
  const nextBlockFee = useBlockchainStore((state) => state.nextBlockFee)

  if (inputs.size === 0 || outputs.length === 0) {
    return null
  }

  const { vsize } = estimateBuilderTransactionSize(
    inputs,
    outputs,
    account ? getMultisigSpendPolicy(account) : undefined
  )

  return checkDraftPrivacy({
    fee,
    fees: feesFromNextBlockFee(nextBlockFee),
    inputs,
    outputTxCounts: outputTxCountsOf(account),
    outputs,
    rbf,
    status,
    timeLock,
    vsize
  })
}

/** Only the next-block rate is known here, so only an outsized fee is flagged. */
function feesFromNextBlockFee(nextBlockFee: number | null) {
  if (nextBlockFee === null) {
    return null
  }

  const fees: RecommendedFees = {
    economyFee: 0,
    fastestFee: nextBlockFee,
    halfHourFee: nextBlockFee,
    hourFee: nextBlockFee,
    minimumFee: 0
  }
  return fees
}

function outputTxCountsOf(account: Account | undefined) {
  if (!account?.addresses) {
    return null
  }

  return new Map(
    account.addresses.map((address) => [
      address.address,
      address.transactions.length
    ])
  )
}
