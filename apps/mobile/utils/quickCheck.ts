import type { Account } from '@/types/models/Account'

type Keychain = NonNullable<Account['addresses'][number]['keychain']>

/**
 * What the server reports for one address. Confirmed history is compared by
 * count (Esplora reports counts without paging through history); unconfirmed
 * history by txid, so a replaced transaction is noticed.
 */
type AddressActivity = {
  address: string
  confirmedCount: number
  unconfirmedTxids: readonly string[]
}

type QuickCheckAccount = Pick<Account, 'addresses' | 'transactions' | 'utxos'>

const KEYCHAINS: readonly Keychain[] = ['external', 'internal']

function isConfirmed(blockHeight: number | undefined) {
  return blockHeight !== undefined && blockHeight > 0
}

function lastUsedIndex(account: QuickCheckAccount, keychain: Keychain) {
  const usedIndexes = account.addresses
    .filter(
      (address) =>
        address.keychain === keychain && address.transactions.length > 0
    )
    .map((address) => address.index ?? -1)
  return Math.max(-1, ...usedIndexes)
}

function unusedAddressesUpToStopGap(
  account: QuickCheckAccount,
  keychain: Keychain,
  stopGap: number
) {
  const lastUsed = lastUsedIndex(account, keychain)
  return account.addresses.filter(
    ({ index, keychain: addressKeychain, transactions }) =>
      addressKeychain === keychain &&
      index !== undefined &&
      index <= lastUsed + stopGap &&
      transactions.length === 0
  )
}

/**
 * The addresses whose history can change if no address is reused: those
 * holding a UTXO (a spend), those with an unconfirmed transaction (it
 * confirms, or is replaced or evicted), and the unused ones of each keychain
 * up to the stop gap after its last used address (a new payment). Unused ones
 * before the last used address count too: Receive hands them out.
 */
function getQuickCheckAddresses(
  account: QuickCheckAccount,
  stopGap: number
): string[] {
  const selected = new Set<string>()

  for (const utxo of account.utxos) {
    if (utxo.addressTo) {
      selected.add(utxo.addressTo)
    }
  }

  const unconfirmed = new Set(
    account.transactions
      .filter((tx) => !isConfirmed(tx.blockHeight))
      .map((tx) => tx.id)
  )
  for (const address of account.addresses) {
    if (address.transactions.some((txid) => unconfirmed.has(txid))) {
      selected.add(address.address)
    }
  }

  for (const keychain of KEYCHAINS) {
    for (const address of unusedAddressesUpToStopGap(
      account,
      keychain,
      stopGap
    )) {
      selected.add(address.address)
    }
  }

  return [...selected]
}

type PartialSyncScriptPosition = {
  index: number
  keychain: Keychain
}

type PartialSyncOutpoint = {
  txid: string
  vout: number
}

/**
 * Targeted sync request for BDK's partial script sync
 * (`syncScriptsWithElectrum` / `syncScriptsWithEsplora`, PR #24).
 * Covers the exact hot set assuming no address reuse:
 *  - scripts: hot addresses (UTXO-bearing, unconfirmed, unused up to stopGap
 *    after the last used one) mapped to their (keychain, index) position
 *  - outpoints: current UTXOs so BDK detects spends directly
 *  - txids: unconfirmed transactions so BDK sees confirmations/evictions
 */
type PartialSyncTarget = {
  outpoints: PartialSyncOutpoint[]
  scripts: PartialSyncScriptPosition[]
  txids: string[]
}

function getPartialSyncTarget(
  account: QuickCheckAccount,
  stopGap: number
): PartialSyncTarget {
  const hotAddresses = new Set(getQuickCheckAddresses(account, stopGap))

  const seenScripts = new Set<string>()
  const scripts: PartialSyncScriptPosition[] = []
  for (const address of account.addresses) {
    if (
      !hotAddresses.has(address.address) ||
      !address.keychain ||
      address.index === undefined
    ) {
      continue
    }
    const key = `${address.keychain}:${address.index}`
    if (seenScripts.has(key)) {
      continue
    }
    seenScripts.add(key)
    scripts.push({ index: address.index, keychain: address.keychain })
  }

  const seenOutpoints = new Set<string>()
  const outpoints: PartialSyncOutpoint[] = []
  for (const utxo of account.utxos) {
    const key = `${utxo.txid}:${utxo.vout}`
    if (seenOutpoints.has(key)) {
      continue
    }
    seenOutpoints.add(key)
    outpoints.push({ txid: utxo.txid, vout: utxo.vout })
  }

  const txids = [
    ...new Set(
      account.transactions
        .filter((tx) => !isConfirmed(tx.blockHeight))
        .map((tx) => tx.id)
    )
  ]

  return { outpoints, scripts, txids }
}

function knownActivity(account: QuickCheckAccount) {
  const blockHeightByTxid = new Map(
    account.transactions.map((tx) => [tx.id, tx.blockHeight])
  )
  return new Map(
    account.addresses.map((address) => {
      const confirmed = address.transactions.filter((txid) =>
        isConfirmed(blockHeightByTxid.get(txid))
      )
      const unconfirmed = address.transactions.filter(
        (txid) => !isConfirmed(blockHeightByTxid.get(txid))
      )
      return [
        address.address,
        { confirmedCount: confirmed.length, unconfirmed: new Set(unconfirmed) }
      ]
    })
  )
}

/**
 * Whether the server reports activity the account doesn't have: a new
 * payment or spend, a confirmation, or an unconfirmed transaction that was
 * replaced or evicted.
 */
function hasActivityChanged(
  account: QuickCheckAccount,
  activity: readonly AddressActivity[]
): boolean {
  const known = knownActivity(account)
  return activity.some(({ address, confirmedCount, unconfirmedTxids }) => {
    const entry = known.get(address)
    if (!entry) {
      return true
    }
    if (entry.confirmedCount !== confirmedCount) {
      return true
    }
    if (entry.unconfirmed.size !== unconfirmedTxids.length) {
      return true
    }
    return unconfirmedTxids.some((txid) => !entry.unconfirmed.has(txid))
  })
}

type CanQuickCheckParams = {
  account: Pick<Account, 'addresses' | 'lastSyncedAt' | 'syncStatus'>
}

/**
 * A quick check stands in for a sync once the account has synced: the first
 * sync checks every address. Assuming no address reuse, only the addresses a
 * quick check asks about can change, so every address is checked again only
 * on "Check all addresses" or when a quick check finds a change.
 */
function canQuickCheck({ account }: CanQuickCheckParams): boolean {
  if (account.syncStatus === 'unsynced' || account.addresses.length === 0) {
    return false
  }
  return Boolean(account.lastSyncedAt)
}

export {
  canQuickCheck,
  getPartialSyncTarget,
  getQuickCheckAddresses,
  hasActivityChanged
}
export type {
  AddressActivity,
  PartialSyncOutpoint,
  PartialSyncScriptPosition,
  PartialSyncTarget
}
