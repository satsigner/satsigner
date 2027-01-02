/**
 * Adapter boundary: Satsigner's UTXOs, labels and exclusions → the coin
 * selection advisor input. Label tags are read from the label text, which is
 * how Satsigner's BIP-329 labels carry them ("[KYC] bitstamp", "coinjoin").
 */
import type { Label } from '@/types/bips/329'
import type { Account } from '@/types/models/Account'

import {
  adviseCoinSelection,
  buildCoinInputs,
  scriptType
} from '../coin-selection'
import type { CoinSelectionAdvice, CoinSelectionInput } from '../coin-selection'
import type { LabelTag } from '../labels'
import { toWalletAddressInfos } from './walletAdapter'

const TAG_PATTERNS: [RegExp, LabelTag][] = [
  [/\b(no[\s-]?kyc|sinkyc|non[\s-]?kyc)\b/i, 'nokyc'],
  [/\b(kyc|exchange|bitstamp|kraken|coinbase|binance)\b/i, 'kyc'],
  [/\b(coinjoin|cj|whirlpool|wabisabi|joinmarket)\b/i, 'cj'],
  [/\b(toxic|t[oó]xico)\b/i, 'toxic'],
  [/\b(change|cambio)\b/i, 'change'],
  [/\b(person|persona|p2p)\b/i, 'person']
]

export function labelTagsOf(text: string): LabelTag[] {
  const tags: LabelTag[] = []
  for (const [pattern, tag] of TAG_PATTERNS) {
    if (!pattern.test(text)) {
      continue
    }
    if (tag === 'kyc' && tags.includes('nokyc')) {
      continue
    }
    if (!tags.includes(tag)) {
      tags.push(tag)
    }
  }
  return tags
}

export function toCoinSelectionInputs(account: Account): CoinSelectionInput[] {
  const infos = toWalletAddressInfos(account)
  const excluded = new Set(account.excludedUtxoOutpoints)

  return buildCoinInputs(infos).map((coin) => {
    const outpoint = `${coin.utxo.txid}:${coin.utxo.vout}`
    const label = labelOf(account, outpoint, coin.address)
    const tags = labelTagsOf(label)

    return {
      ...coin,
      frozen: excluded.has(outpoint),
      label,
      labelObserver: observerOf(label),
      labelOrigins: label
        ? [labelOriginOf(account, outpoint, coin.address)]
        : [],
      labelPlatform: platformOf(label),
      labelTags: tags
    }
  })
}

export function adviseAccountCoinSelection({
  account,
  amount,
  feeRate,
  recipientAddress
}: {
  account: Account
  amount: number
  feeRate: number
  recipientAddress?: string
}): CoinSelectionAdvice {
  return adviseCoinSelection(
    toCoinSelectionInputs(account),
    amount,
    feeRate,
    undefined,
    recipientAddress ? { recipientType: scriptType(recipientAddress) } : {}
  )
}

function lookupLabel(account: Account, ref: string): Label | undefined {
  const label = account.labels[ref]
  if (!label || label.label.trim() === '') {
    return undefined
  }
  return label
}

function labelOf(account: Account, outpoint: string, address: string) {
  const label =
    lookupLabel(account, outpoint)?.label ??
    lookupLabel(account, address)?.label
  return label?.trim() ?? ''
}

function labelOriginOf(account: Account, outpoint: string, address: string) {
  const label = lookupLabel(account, outpoint) ?? lookupLabel(account, address)
  return label?.origin?.trim() ?? ''
}

const OBSERVER_SEPARATOR = '·'

function observerOf(label: string) {
  const [observer] = label.split(OBSERVER_SEPARATOR)
  return observer?.trim() ?? ''
}

function platformOf(label: string) {
  const parts = label.split(OBSERVER_SEPARATOR)
  return parts.length > 2 ? (parts[2]?.trim() ?? '') : ''
}
