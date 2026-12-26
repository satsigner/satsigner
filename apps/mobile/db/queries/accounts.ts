import { getUnlockedVault } from '@/store/accountVaultSession'
import { LockedSecretEnvelopeSchema } from '@/types/models/Account'
import type { Account, LockedSecretEnvelope } from '@/types/models/Account'
import {
  createLockedAccountStub,
  hydrateUnlockedAccount,
  openAccountData
} from '@/utils/accountVaultData'

import { getDb } from '../connection'
import { rowToAccount, rowToAddress, rowToNostrDm, rowToUtxo } from '../mappers'
import type {
  AccountRow,
  AddressRow,
  NostrDmRow,
  TransactionRow,
  UtxoRow
} from '../mappers'
import {
  getAddressTxIdsByAccount,
  getAddressUtxoRefsByAccount,
  hydrateTransactionRows
} from './children'
import { getLabelsByAccount } from './labels'

function parseLockedEnvelope(
  raw: string | null | undefined
): LockedSecretEnvelope | null {
  if (!raw) {
    return null
  }
  try {
    const parsed = LockedSecretEnvelopeSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function getAccounts(): Account[] {
  const db = getDb()
  const { rows } = db.execute<AccountRow>(
    'SELECT * FROM accounts ORDER BY display_index ASC'
  )
  return rows._array.map((row) => hydrateAccount(row))
}

function getAccountById(id: string): Account | undefined {
  const db = getDb()
  const row = db
    .execute<AccountRow>('SELECT * FROM accounts WHERE id = ?', [id])
    .rows.item(0)
  if (!row) {
    return undefined
  }
  return hydrateAccount(row)
}

function getAccountLockedData(id: string): LockedSecretEnvelope | null {
  const db = getDb()
  const row = db
    .execute<{ locked_data: string | null }>(
      'SELECT locked_data FROM accounts WHERE id = ?',
      [id]
    )
    .rows.item(0)
  return parseLockedEnvelope(row?.locked_data)
}

function hydratePasswordProtectedAccount(row: AccountRow): Account {
  const stubBase = {
    createdAt: new Date(row.created_at),
    displayIndex: row.display_index ?? 0,
    id: row.id,
    name: row.name,
    network: row.network
  }
  const vault = getUnlockedVault(row.id)
  if (!vault) {
    return createLockedAccountStub(stubBase)
  }
  const envelope = parseLockedEnvelope(row.locked_data)
  if (!envelope) {
    // Legacy password-protected row (pre-locked_data): fall back to its
    // plaintext columns once the password has been verified.
    return hydratePlaintextAccount(row)
  }
  const data = openAccountData(envelope, vault.passwordKey.key)
  if (!data) {
    return createLockedAccountStub(stubBase)
  }
  return hydrateUnlockedAccount(stubBase, data)
}

function hydrateAccount(row: AccountRow): Account {
  if (row.password_protected === 1) {
    return hydratePasswordProtectedAccount(row)
  }
  return hydratePlaintextAccount(row)
}

function hydratePlaintextAccount(row: AccountRow): Account {
  const db = getDb()
  const accountId = row.id

  const { rows: txRows } = db.execute<TransactionRow>(
    'SELECT * FROM transactions WHERE account_id = ?',
    [accountId]
  )
  const transactions = hydrateTransactionRows(txRows._array, accountId)

  const { rows: utxoRows } = db.execute<UtxoRow>(
    'SELECT * FROM utxos WHERE account_id = ?',
    [accountId]
  )
  const utxos = utxoRows._array.map((utxoRow) => rowToUtxo(utxoRow))

  const { rows: addrRows } = db.execute<AddressRow>(
    'SELECT * FROM addresses WHERE account_id = ?',
    [accountId]
  )
  const addressTxIds = getAddressTxIdsByAccount(accountId)
  const addressUtxoRefs = getAddressUtxoRefsByAccount(accountId)
  const addresses = addrRows._array.map((addrRow) =>
    rowToAddress(
      addrRow,
      addressTxIds.get(addrRow.address) ?? [],
      addressUtxoRefs.get(addrRow.address) ?? []
    )
  )

  const labels = getLabelsByAccount(accountId)

  const { rows: dmRows } = db.execute<NostrDmRow>(
    'SELECT * FROM nostr_dms WHERE account_id = ? ORDER BY created_at, rowid',
    [accountId]
  )
  const dms = dmRows._array.map((dmRow) => rowToNostrDm(dmRow))

  const { rows: relayRows } = db.execute<{ url: string }>(
    'SELECT url FROM nostr_relays WHERE account_id = ?',
    [accountId]
  )
  const relays = relayRows._array.map((r) => r.url)

  const { rows: deviceRows } = db.execute<{ device_npub: string }>(
    'SELECT device_npub FROM nostr_trusted_devices WHERE account_id = ?',
    [accountId]
  )
  const trustedDevices = deviceRows._array.map((d) => d.device_npub)

  return rowToAccount(
    row,
    transactions,
    utxos,
    addresses,
    labels,
    dms,
    relays,
    trustedDevices
  )
}

export { getAccountById, getAccountLockedData, getAccounts }
