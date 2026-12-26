import { checkMeltQuote } from '@/api/ecash'
import { ECASH_PENDING_MELT_TIMEOUT_MS } from '@/constants/ecash'
import { recordFailedMelt, recordPaidMelt } from '@/services/ecash/meltRecord'
import { getEcashWalletOptions } from '@/services/ecash/walletOptions'
import { useEcashStore } from '@/store/ecash'
import type { EcashMeltResult } from '@/types/models/Ecash'
import { assertNever } from '@/utils/assertNever'
import { listPendingMelts } from '@/utils/ecashMelt'
import type { PendingMelt } from '@/utils/ecashMelt'
import { withTimeout } from '@/utils/time'

type PendingMeltResult = 'waiting' | 'paid' | 'released'

const quoteIdsInProgress = new Set<string>()

function isAccountKnown(accountId: string) {
  return useEcashStore.getState().accounts.some(({ id }) => id === accountId)
}

async function askMint({
  accountId,
  changeOutputs,
  mintUrl,
  quoteId
}: PendingMelt): Promise<EcashMeltResult> {
  const options = await getEcashWalletOptions(accountId)
  try {
    return await checkMeltQuote(
      accountId,
      mintUrl,
      quoteId,
      changeOutputs,
      options
    )
  } catch {
    return { status: 'pending' }
  }
}

async function advancePendingMelt(
  pendingMelt: PendingMelt
): Promise<PendingMeltResult> {
  const result = await askMint(pendingMelt)
  if (!isAccountKnown(pendingMelt.accountId)) {
    return 'waiting'
  }
  switch (result.status) {
    case 'pending': {
      return 'waiting'
    }
    case 'paid': {
      recordPaidMelt(pendingMelt, result.change)
      return 'paid'
    }
    case 'unpaid': {
      recordFailedMelt(pendingMelt)
      return 'released'
    }
    default: {
      return assertNever(result)
    }
  }
}

/**
 * Runs a payment that stores its own outcome. Until then the mint may still
 * report the quote as unpaid, which would release proofs that are being spent.
 */
async function withoutSettling<T>(quoteId: string, pay: () => Promise<T>) {
  quoteIdsInProgress.add(quoteId)
  try {
    return await pay()
  } finally {
    quoteIdsInProgress.delete(quoteId)
  }
}

async function advanceAndRelease(
  pendingMelt: PendingMelt
): Promise<PendingMeltResult> {
  try {
    return await advancePendingMelt(pendingMelt)
  } catch {
    return 'waiting'
  } finally {
    quoteIdsInProgress.delete(pendingMelt.quoteId)
  }
}

async function settlePendingMelt(
  pendingMelt: PendingMelt
): Promise<PendingMeltResult> {
  quoteIdsInProgress.add(pendingMelt.quoteId)
  try {
    return await withTimeout(
      advanceAndRelease(pendingMelt),
      ECASH_PENDING_MELT_TIMEOUT_MS
    )
  } catch {
    return 'waiting'
  }
}

/**
 * Asks the mint about every pending Lightning payment once. A paid one is
 * settled; a failed one returns its reserved proofs to the balance.
 */
function settlePendingMelts(): Promise<PendingMeltResult[]> {
  const dueMelts = listPendingMelts(useEcashStore.getState()).filter(
    ({ quoteId }) => !quoteIdsInProgress.has(quoteId)
  )
  return Promise.all(dueMelts.map(settlePendingMelt))
}

export { type PendingMeltResult, settlePendingMelts, withoutSettling }
