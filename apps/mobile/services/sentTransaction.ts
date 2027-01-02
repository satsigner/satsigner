import { saveBrantaPayee } from '@/db/mutations/brantaPayees'
import { useAccountsStore } from '@/store/accounts'
import { useSettingsStore } from '@/store/settings'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Network } from '@/types/settings/blockchain'
import { selectTransactionPayee } from '@/utils/brantaPayee'
import {
  addSentTransactionToAccount,
  buildSentTransactionLabels,
  getSentOutputVouts
} from '@/utils/sentTransaction'
import type { SentTransaction } from '@/utils/sentTransaction'

function readSentTransaction(txid: string, network: Network): SentTransaction {
  const builder = useTransactionBuilderStore.getState()
  return {
    fee: builder.fee,
    includePayeeName: useSettingsStore.getState().brantaLabelSyncEnabled,
    inputs: [...builder.inputs.values()],
    outputs: builder.outputs,
    rbf: builder.rbf,
    replacesTxid: builder.replacesTxid,
    signedTx: builder.signedTx,
    txid,
    vouts: getSentOutputVouts(builder.outputs, {
      network,
      psbtBase64: builder.psbt?.toBase64(),
      signedTxHex: builder.signedTx
    })
  }
}

function savePayee(accountId: string, sent: SentTransaction) {
  const branta = selectTransactionPayee(sent.outputs)
  if (!branta) {
    return
  }
  try {
    saveBrantaPayee(accountId, sent.txid, branta)
  } catch {
    // The payee row is display-only. A failed write must not skip history.
  }
}

function findAccount(accountId: string) {
  return useAccountsStore
    .getState()
    .accounts.find((entry) => entry.id === accountId)
}

function applySentTransaction(accountId: string, txid: string) {
  const account = findAccount(accountId)
  if (!account) {
    return
  }
  const sent = readSentTransaction(txid, account.network)
  // A pasted transaction was not built here: only the sync knows its amounts.
  if (sent.inputs.length === 0 && sent.outputs.length === 0) {
    return
  }
  const { importLabels, updateAccount } = useAccountsStore.getState()
  const ownAddresses = new Set(account.addresses.map((entry) => entry.address))
  savePayee(accountId, sent)
  importLabels(accountId, buildSentTransactionLabels(sent, ownAddresses))

  const labelledAccount = findAccount(accountId)
  const updatedAccount = labelledAccount
    ? addSentTransactionToAccount(labelledAccount, sent)
    : undefined
  if (updatedAccount) {
    updateAccount(updatedAccount)
  }
}

/**
 * Saves the labels of the transaction the builder just broadcast and shows it
 * in the account before the next sync. Call it before clearing the builder.
 */
export function recordSentTransaction(accountId: string, txid: string) {
  try {
    applySentTransaction(accountId, txid)
  } catch {
    // The broadcast already succeeded: labels and the optimistic entry are a
    // convenience, and the next sync brings the transaction in.
  }
}
