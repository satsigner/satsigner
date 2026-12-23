import { getMintBalance } from '@/api/ecash'
import { useEcashStore } from '@/store/ecash'
import type { EcashProof, MeltQuote } from '@/types/models/Ecash'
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
  const { mintUrl, quote: quoteId } = quote
  store.addTransaction(accountId, {
    amount: quote.amount,
    expiry: quote.expiry,
    id: transactionId,
    invoice: quoteId,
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
  return { accountId, mintUrl, quoteId, reservedProofs: send, transactionId }
}

function recordPaidMelt(
  { accountId, mintUrl, transactionId }: PendingMelt,
  change: EcashProof[] = []
) {
  const store = useEcashStore.getState()
  store.addProofs(accountId, change)
  syncMintBalance(accountId, mintUrl)
  store.updateTransaction(accountId, transactionId, {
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
    reservedProofs: undefined,
    status: 'failed'
  })
}

export { recordFailedMelt, recordPaidMelt, recordStartedMelt }
