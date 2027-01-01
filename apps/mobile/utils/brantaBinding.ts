import { hex } from '@scure/base'

import { BrantaDestinationSchema } from '@/types/models/Branta'
import type {
  BrantaDestination,
  BrantaLookupNotice,
  BrantaLookupResult,
  BrantaMatch,
  BrantaPayee
} from '@/types/models/Branta'
import type { Output } from '@/types/models/Output'
import type { Network } from '@/types/settings/blockchain'
import { outputScriptFor, parsePsbt } from '@/utils/psbtInspection'

type VerifiedOutput = Pick<Output, 'branta' | 'brantaAddress' | 'to'>

type BoundBrantaResult = {
  notice: BrantaLookupNotice | null
  payee: BrantaPayee | null
}

const NO_BRANTA_RESULT: BrantaLookupResult = { match: null, notice: null }

const BECH32_ADDRESS = /^(?:bc|bcrt|tb)1/i

/** Drops what this app cannot pay, such as stablecoins on other chains. */
function payableDestinations(destinations: unknown[]): BrantaDestination[] {
  return destinations.flatMap((destination) => {
    const parsed = BrantaDestinationSchema.safeParse(destination)
    return parsed.success ? [parsed.data] : []
  })
}

function bitcoinDestination(address: string): BrantaDestination {
  return { type: 'bitcoin_address', value: address }
}

/** Every payable format ignores letter case, except base58 addresses. */
function comparableValue({ type, value }: BrantaDestination): string {
  const trimmed = value.trim()
  if (type === 'bitcoin_address' && !BECH32_ADDRESS.test(trimmed)) {
    return trimmed
  }
  return trimmed.toLowerCase()
}

function isMatchedDestination(
  match: BrantaMatch,
  paying: BrantaDestination | null
): boolean {
  if (!paying) {
    return false
  }
  return match.destinations.some(
    (destination) =>
      destination.type === paying.type &&
      comparableValue(destination) === comparableValue(paying)
  )
}

/**
 * Branta verifies the text that was scanned, not what the app pays, and the
 * two can read the same text differently. The payee is only shown when the
 * destination being paid is one Branta matched. `paying` is null for a
 * destination Branta cannot verify, such as an LNURL.
 */
function bindBrantaResult(
  { match, notice }: BrantaLookupResult,
  paying: BrantaDestination | null
): BoundBrantaResult {
  if (!match) {
    return { notice, payee: null }
  }
  if (!isMatchedDestination(match, paying)) {
    return { notice: 'mismatch', payee: null }
  }
  return { notice, payee: match.payee }
}

function outputBrantaMatch({
  branta,
  brantaAddress
}: Pick<Output, 'branta' | 'brantaAddress'>): BrantaMatch | null {
  if (!branta || !brantaAddress) {
    return null
  }
  return { destinations: [bitcoinDestination(brantaAddress)], payee: branta }
}

function verifiedOutputPayee(output: VerifiedOutput): BrantaPayee | null {
  const match = outputBrantaMatch(output)
  return bindBrantaResult(
    { match, notice: null },
    bitcoinDestination(output.to)
  ).payee
}

/** Whether a PSBT pays the address of every payee saved as verified. */
function psbtPaysVerifiedPayees(
  psbtBase64: string,
  outputs: Pick<Output, 'branta' | 'brantaAddress'>[],
  network: Network
): boolean {
  const verifiedAddresses = outputs.flatMap(({ branta, brantaAddress }) =>
    branta && brantaAddress ? [brantaAddress] : []
  )
  if (verifiedAddresses.length === 0) {
    return true
  }
  const paidScripts = new Set(
    parsePsbt(psbtBase64)?.txOutputs.map(({ script }) => hex.encode(script))
  )
  return verifiedAddresses.every((address) => {
    const script = outputScriptFor(address, network)
    return script !== null && paidScripts.has(hex.encode(script))
  })
}

export {
  bindBrantaResult,
  bitcoinDestination,
  NO_BRANTA_RESULT,
  outputBrantaMatch,
  payableDestinations,
  psbtPaysVerifiedPayees,
  verifiedOutputPayee
}
