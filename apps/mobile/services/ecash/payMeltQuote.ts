import { meltProofs, swapProofsForMelt } from '@/api/ecash'
import { EcashPaymentError } from '@/services/ecash/lightningPayment'
import {
  recordFailedMelt,
  recordMeltChangeOutputs,
  recordPaidMelt,
  recordStartedMelt
} from '@/services/ecash/meltRecord'
import { withoutSettling } from '@/services/ecash/pendingMelts'
import type { EcashProof, MeltQuote, WalletOptions } from '@/types/models/Ecash'
import { assertNever } from '@/utils/assertNever'
import { randomKey } from '@/utils/crypto'
import type { PendingMelt } from '@/utils/ecashMelt'

const TRANSACTION_ID_RANDOM_LENGTH = 9

type PayMeltQuoteParams = {
  accountId: string
  options: WalletOptions
  proofs: EcashProof[]
  quote: MeltQuote
}

async function settleStartedMelt(
  startedMelt: PendingMelt,
  { accountId, options, quote }: PayMeltQuoteParams
) {
  const result = await meltProofs(
    accountId,
    quote,
    startedMelt.reservedProofs,
    (changeOutputs) => recordMeltChangeOutputs(startedMelt, changeOutputs),
    options
  ).catch((error: unknown) => {
    recordFailedMelt(startedMelt)
    throw error
  })
  switch (result.status) {
    case 'paid': {
      recordPaidMelt(startedMelt, result.change)
      return
    }
    case 'unpaid': {
      recordFailedMelt(startedMelt)
      throw new EcashPaymentError({ reason: 'meltUnpaid' })
    }
    case 'pending': {
      throw new EcashPaymentError({ reason: 'meltPending' })
    }
    default: {
      assertNever(result)
    }
  }
}

/**
 * Pays a melt quote and stores every step. The swapped proofs are stored
 * before the payment starts: it can take minutes, and an app closed meanwhile
 * would lose them. Throws `EcashPaymentError` unless the invoice was paid.
 */
async function payMeltQuote(params: PayMeltQuoteParams) {
  const { accountId, options, proofs, quote } = params
  const transactionId = `melt_${Date.now()}_${await randomKey(TRANSACTION_ID_RANDOM_LENGTH)}`
  const { keep, send } = await swapProofsForMelt(
    accountId,
    quote,
    proofs,
    options
  )
  await withoutSettling(quote.quote, () =>
    settleStartedMelt(
      recordStartedMelt({
        accountId,
        consumedProofs: proofs,
        keep,
        quote,
        send,
        transactionId
      }),
      params
    )
  )
}

export { payMeltQuote }
