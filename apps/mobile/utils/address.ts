import { t } from '@/locales'
import type { Account } from '@/types/models/Account'
import type { Address } from '@/types/models/Address'
import type { ScriptVersionType } from '@/types/models/Script'
import type { Transaction } from '@/types/models/Transaction'
import { parseLabel } from '@/utils/parse'

const P2WPKH_ADDRESS_MIN_LENGTH = 42
const P2WPKH_ADDRESS_MAX_LENGTH = 44
const P2WSH_ADDRESS_MIN_LENGTH = 60
const P2WSH_ADDRESS_MAX_LENGTH = 62

export function normalizeAddressSet(addresses: Iterable<string>): Set<string> {
  const set = new Set<string>()
  for (const address of addresses) {
    const normalized = address.trim()
    if (normalized) {
      set.add(normalized)
    }
  }
  return set
}

export function getAccountAddressSets(accountAddresses: Account['addresses']) {
  const ownAddresses = new Set<string>()
  const internalAddresses = new Set<string>()

  for (const entry of accountAddresses) {
    const normalized = entry.address.trim()
    if (!normalized) {
      continue
    }
    ownAddresses.add(normalized)
    if (entry.keychain === 'internal') {
      internalAddresses.add(normalized)
    }
  }

  return { internalAddresses, ownAddresses }
}

export function isAddressUsed(
  transactions: Pick<Transaction, 'vout'>[],
  address: string
) {
  return transactions.some((tx) =>
    tx.vout.some((output) => output.address === address)
  )
}

export function hasSameAddresses(
  current: Pick<Address, 'address'>[],
  next: Pick<Address, 'address'>[]
) {
  return (
    current.length === next.length &&
    next.every((entry, index) => current[index].address === entry.address)
  )
}

export function isChangeOutputLabel(label: string): boolean {
  const { label: parsed } = parseLabel(label || '')
  const lower = parsed.toLowerCase().trim()
  const defaultChange = t('sign.changeAddressLabelDefault').toLowerCase()

  return (
    lower === defaultChange ||
    lower.startsWith('[change]') ||
    lower.startsWith('[decoy]') ||
    lower.includes('[change for]')
  )
}

export function isChangeOutputAddress(
  address: string,
  internalAddresses: Set<string>
): boolean {
  const normalized = address.trim()
  return normalized !== '' && internalAddresses.has(normalized)
}

export function getScriptVersionType(
  address: string
): ScriptVersionType | null {
  const isBase58 = /^[1-9A-HJ-NP-Za-km-z]+$/.test(address)
  const isBech32 = /^(bc1|tb1)[0-9a-z]+$/.test(address.toLowerCase())

  if (!isBase58 && !isBech32) {
    return null
  }

  if (isBase58 && !isBech32) {
    switch (address[0]) {
      case '1':
      case 'm':
      case 'n': {
        return 'P2PKH'
      }
      case '3':
      case '2': {
        return 'P2SH'
      }
      default: {
        return null
      }
    }
  }

  const prefix = address.toLowerCase().startsWith('bc1') ? 'bc1' : 'tb1'
  const data = address.toLowerCase().slice(prefix.length)

  switch (data[0]) {
    case 'p': {
      return 'P2TR'
    }
    case 'q': {
      if (
        address.length >= P2WPKH_ADDRESS_MIN_LENGTH &&
        address.length <= P2WPKH_ADDRESS_MAX_LENGTH
      ) {
        return 'P2WPKH'
      }
      if (
        address.length >= P2WSH_ADDRESS_MIN_LENGTH &&
        address.length <= P2WSH_ADDRESS_MAX_LENGTH
      ) {
        return 'P2WSH'
      }
      break
    }
    default: {
      break
    }
  }

  return null
}
