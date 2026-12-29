import { MeltQuoteState } from '@cashu/cashu-ts'

import type {
  EcashChangeOutput,
  EcashMeltResult,
  EcashProof,
  EcashTransaction
} from '@/types/models/Ecash'
import { assertNever } from '@/utils/assertNever'

type EcashMeltStatus = EcashMeltResult['status']

/** A Lightning payment from ecash that the mint has not settled yet. */
type PendingMelt = {
  accountId: string
  changeOutputs: EcashChangeOutput[]
  mintUrl: string
  quoteId: string
  reservedProofs: EcashProof[]
  transactionId: string
}

type PendingMeltSource = {
  accounts: { id: string }[]
  transactions: Record<string, EcashTransaction[]>
}

/**
 * The mint answers a melt with the quote state instead of throwing, so only
 * `PAID` means the Lightning payment went through.
 */
function toEcashMeltStatus(state: MeltQuoteState): EcashMeltStatus {
  switch (state) {
    case MeltQuoteState.PAID: {
      return 'paid'
    }
    case MeltQuoteState.PENDING: {
      return 'pending'
    }
    case MeltQuoteState.UNPAID: {
      return 'unpaid'
    }
    default: {
      return assertNever(state)
    }
  }
}

function toPendingMelt(
  accountId: string,
  {
    changeOutputs,
    id,
    mintUrl,
    quoteId,
    reservedProofs,
    status,
    type
  }: EcashTransaction
): PendingMelt | undefined {
  if (type !== 'melt' || status !== 'pending' || !quoteId) {
    return undefined
  }
  return {
    accountId,
    changeOutputs: changeOutputs ?? [],
    mintUrl,
    quoteId,
    reservedProofs: reservedProofs ?? [],
    transactionId: id
  }
}

function listPendingMelts({
  accounts,
  transactions
}: PendingMeltSource): PendingMelt[] {
  return accounts.flatMap(({ id }) =>
    (transactions[id] ?? []).flatMap(
      (transaction) => toPendingMelt(id, transaction) ?? []
    )
  )
}

function hasPendingMelts(source: PendingMeltSource): boolean {
  return listPendingMelts(source).length > 0
}

/** Earlier versions stored the quote id of a payment in place of its invoice. */
function getPaidInvoice({
  invoice,
  quoteId
}: Pick<EcashTransaction, 'invoice' | 'quoteId'>): string | undefined {
  return invoice === quoteId ? undefined : invoice
}

export {
  getPaidInvoice,
  hasPendingMelts,
  listPendingMelts,
  type PendingMelt,
  toEcashMeltStatus
}
