import { decode } from 'bitcoin-decoder'

import type {
  ArkDestinationDraft,
  ArkDestinationParseResult,
  ArkSendInput
} from '@/types/models/Ark'
import type { BrantaDestination } from '@/types/models/Branta'
import { bitcoinDestination } from '@/utils/brantaBinding'

/** Null for the kinds Branta cannot verify. */
export function arkBrantaDestination(
  payment: ArkDestinationDraft | ArkSendInput
): BrantaDestination | null {
  if (payment.kind === 'arkoor') {
    return { type: 'ark_address', value: payment.address }
  }
  if (payment.kind === 'bolt11') {
    return { type: 'bolt11', value: payment.invoice }
  }
  if (payment.kind === 'onchain') {
    return bitcoinDestination(payment.address)
  }
  return null
}

export async function parseArkDestination(
  raw: string
): Promise<ArkDestinationParseResult> {
  const trimmed = raw?.trim()
  if (!trimmed) {
    return { ok: false, reason: 'invalid' }
  }

  const decoded = await decode(trimmed)
  if (!decoded.valid) {
    return { ok: false, reason: 'invalid' }
  }
  if (decoded.kind !== 'payment') {
    return { ok: false, reason: 'unsupported' }
  }

  const { destination, metadata } = decoded

  switch (destination.type) {
    case 'ark-address': {
      return {
        draft: {
          address: destination.value,
          kind: 'arkoor',
          requestedAmountSats: metadata?.amount
        },
        ok: true
      }
    }
    case 'bolt11': {
      return {
        draft: {
          amountSatsFromInvoice: metadata?.amount,
          description: metadata?.description,
          invoice: destination.value,
          kind: 'bolt11'
        },
        ok: true
      }
    }
    case 'lnaddress': {
      return {
        draft: { address: destination.value, kind: 'lnaddress' },
        ok: true
      }
    }
    case 'lnurl': {
      return {
        draft: { kind: 'lnurl', lnurl: destination.value },
        ok: true
      }
    }
    case 'bitcoin-address': {
      return {
        draft: {
          address: destination.value,
          kind: 'onchain',
          requestedAmountSats: metadata?.amount
        },
        ok: true
      }
    }
    default: {
      return { ok: false, reason: 'unsupported' }
    }
  }
}
