import { getMintBalance } from '@/api/ecash'
import { useEcashStore } from '@/store/ecash'
import type {
  EcashChangeOutput,
  EcashProof,
  MeltQuote
} from '@/types/models/Ecash'
import type { PendingMelt } from '@/utils/ecashMelt'
import { replaceConsumedProofs } from '@/utils/ecashProofs'

type StartedMelt = {
  accountId: string
  consumedProofs: EcashProof[]
  keep: EcashProof[]
  quote: MeltQuote
  send: EcashProof[]
  transactionId: string
}

function getAccountProofs(accountId: string) {
  return useEcashStore.getState().proofs[accountId] ?? []
}

function syncMintBalance(accountId: string, mintUrl: string) {
  useEcashStore
    .getState()
    .updateMintBalance(
      accountId,
      mintUrl,
      getMintBalance(mintUrl, getAccountProofs(accountId))
    )
}

/**
 * Stores a melt whose proofs the mint already swapped, with `send` reserved on
 * its transaction. The transaction goes first, so that an app killed halfway
 * never forgets the new proofs.
 */
function recordStartedMelt({
  accountId,
  consumedProofs,
  keep,
  quote,
  send,
  transactionId
}: StartedMelt): PendingMelt {
  const store = useEcashStore.getState()
  const { invoice, mintUrl, quote: quoteId } = quote
  store.addTransaction(accountId, {
    amount: quote.amount,
    expiry: quote.expiry,
    id: transactionId,
    invoice,
    mintUrl,
    quoteId,
    reservedProofs: send,
    status: 'pending',
    timestamp: new Date().toISOString(),
    type: 'melt'
  })
  store.setProofs(
    accountId,
    replaceConsumedProofs(getAccountProofs(accountId), consumedProofs, keep)
  )
  syncMintBalance(accountId, mintUrl)
  store.removeMeltQuote(accountId, quoteId)
  return {
    accountId,
    changeOutputs: [],
    mintUrl,
    quoteId,
    reservedProofs: send,
    transactionId
  }
}

/** Without its outputs, the change of a payment that settles late is lost. */
function recordMeltChangeOutputs(
  { accountId, transactionId }: PendingMelt,
  changeOutputs: EcashChangeOutput[]
) {
  useEcashStore
    .getState()
    .updateTransaction(accountId, transactionId, { changeOutputs })
}

function recordPaidMelt(
  { accountId, mintUrl, transactionId }: PendingMelt,
  change: EcashProof[]
) {
  const store = useEcashStore.getState()
  store.addProofs(accountId, change)
  syncMintBalance(accountId, mintUrl)
  store.updateTransaction(accountId, transactionId, {
    changeOutputs: undefined,
    reservedProofs: undefined,
    status: 'settled'
  })
}

/** A failed payment frees its reserved proofs at the mint, so they are spendable again. */
function recordFailedMelt({
  accountId,
  mintUrl,
  reservedProofs,
  transactionId
}: PendingMelt) {
  const store = useEcashStore.getState()
  store.addProofs(accountId, reservedProofs)
  syncMintBalance(accountId, mintUrl)
  store.updateTransaction(accountId, transactionId, {
    changeOutputs: undefined,
    reservedProofs: undefined,
    status: 'failed'
  })
}

export {
  recordFailedMelt,
  recordMeltChangeOutputs,
  recordPaidMelt,
  recordStartedMelt
}
