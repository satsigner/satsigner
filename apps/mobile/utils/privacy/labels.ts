/**
 * Coin label tags, the labeling convention of am-i-exposed's guide: where a
 * coin came from (KYC exchange, non-KYC, CoinJoin, a person) or what state it
 * is in (change, toxic).
 *
 * Copied from am-i-exposed (MIT) — see LICENSE.am-i-exposed. Only the tag
 * vocabulary is needed here: Satsigner reads its own BIP-329 labels.
 */
export type LabelTag = 'kyc' | 'nokyc' | 'cj' | 'change' | 'toxic' | 'person'

export const LABEL_TAGS: readonly LabelTag[] = [
  'kyc',
  'nokyc',
  'cj',
  'change',
  'toxic',
  'person'
]
