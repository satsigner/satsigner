import type { NitroSQLiteConnection } from 'react-native-nitro-sqlite'

import { getUnlockedVault } from '@/store/accountVaultSession'
import type { Account, Key } from '@/types/models/Account'
import { sealAccountData } from '@/utils/accountVaultData'

import { getDb, runTransaction } from '../connection'
import { boolToInt, dateToIso, optionalToJson } from '../mappers'
import { clearMessageState } from '../nostrMessageState'
import { upsertAddresses } from './addresses'
import { upsertLabels } from './labels'
import { clearNostrData, upsertNostrData } from './nostr'
import { upsertTransactions } from './transactions'
import { upsertUtxos } from './utxos'

type TransactionContext = NitroSQLiteConnection

function keysToJson(keys: Key[]): string {
  return JSON.stringify(
    keys.map(({ secret: _s, iv: _iv, accountId: _a, ...meta }) => meta)
  )
}

function clearAccountChildData(tx: TransactionContext, accountId: string) {
  tx.execute('DELETE FROM transactions WHERE account_id = ?', [accountId])
  tx.execute('DELETE FROM utxos WHERE account_id = ?', [accountId])
  tx.execute('DELETE FROM addresses WHERE account_id = ?', [accountId])
  // Junction tables have no FK to addresses, so they need explicit deletes.
  // Without these, stale address->tx / address->utxo mappings survive a resync.
  tx.execute('DELETE FROM address_transactions WHERE account_id = ?', [
    accountId
  ])
  tx.execute('DELETE FROM address_utxos WHERE account_id = ?', [accountId])
  clearNostrData(tx, accountId)
}

function scrubAllAccountChildData(tx: TransactionContext, accountId: string) {
  clearAccountChildData(tx, accountId)
  tx.execute('DELETE FROM labels WHERE account_id = ?', [accountId])
  tx.execute('DELETE FROM branta_payees WHERE account_id = ?', [accountId])
}

function insertLockedAccount(account: Account, lockedDataJson: string) {
  runTransaction((tx) => {
    tx.execute(
      `INSERT INTO accounts (
        id, name, network, policy_type, display_index, keys, key_count, keys_required,
        balance, num_addresses, num_transactions, num_utxos, sats_in_mempool,
        created_at, last_synced_at, last_full_check_at, sync_status, sync_progress_total, sync_progress_done,
        birthday_date, rpc_last_block_hash, excluded_utxo_outpoints,
        password_protected, locked_data, nostr_auto_sync, nostr_common_npub, nostr_common_nsec,
        nostr_device_npub, nostr_device_nsec, nostr_device_mnemonic,
        nostr_device_display_name, nostr_device_picture,
        nostr_last_backup_fingerprint, nostr_last_updated, nostr_sync_start,
        nostr_npub_aliases, nostr_npub_profiles
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        account.id,
        account.name,
        account.network,
        'singlesig',
        account.displayIndex,
        '[]',
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        dateToIso(account.createdAt) ?? new Date().toISOString(),
        null,
        null,
        'unsynced',
        null,
        null,
        null,
        null,
        '[]',
        1,
        lockedDataJson,
        0,
        '',
        '',
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        '{}',
        '{}'
      ]
    )
    scrubAllAccountChildData(tx, account.id)
  })
}

function writeLockedAccount(account: Account, lockedDataJson: string) {
  runTransaction((tx) => {
    tx.execute(
      `UPDATE accounts SET
        name = ?, network = ?, policy_type = ?, display_index = ?, keys = ?,
        key_count = ?, keys_required = ?,
        balance = ?, num_addresses = ?, num_transactions = ?,
        num_utxos = ?, sats_in_mempool = ?,
        last_synced_at = ?, last_full_check_at = ?, sync_status = ?,
        sync_progress_total = ?, sync_progress_done = ?,
        birthday_date = ?, rpc_last_block_hash = ?,
        excluded_utxo_outpoints = ?, password_protected = ?, locked_data = ?,
        nostr_auto_sync = ?, nostr_common_npub = ?, nostr_common_nsec = ?,
        nostr_device_npub = ?, nostr_device_nsec = ?, nostr_device_mnemonic = ?,
        nostr_device_display_name = ?, nostr_device_picture = ?,
        nostr_last_backup_fingerprint = ?, nostr_last_updated = ?, nostr_sync_start = ?,
        nostr_npub_aliases = ?, nostr_npub_profiles = ?
      WHERE id = ?`,
      [
        account.name,
        account.network,
        'singlesig',
        account.displayIndex,
        '[]',
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        null,
        null,
        'unsynced',
        null,
        null,
        null,
        null,
        '[]',
        1,
        lockedDataJson,
        0,
        '',
        '',
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        '{}',
        '{}',
        account.id
      ]
    )
    scrubAllAccountChildData(tx, account.id)
  })
}

function insertAccount(account: Account) {
  if (account.passwordProtected) {
    const vault = getUnlockedVault(account.id)
    if (vault) {
      const envelope = sealAccountData(account, vault.passwordKey)
      insertLockedAccount(account, JSON.stringify(envelope))
      return
    }
  }

  runTransaction((tx) => {
    tx.execute(
      `INSERT INTO accounts (
        id, name, network, policy_type, display_index, keys, key_count, keys_required,
        balance, num_addresses, num_transactions, num_utxos, sats_in_mempool,
        created_at, last_synced_at, last_full_check_at, sync_status, sync_progress_total, sync_progress_done,
        birthday_date, rpc_last_block_hash, excluded_utxo_outpoints,
        password_protected, locked_data, nostr_auto_sync, nostr_common_npub, nostr_common_nsec,
        nostr_device_npub, nostr_device_nsec, nostr_device_mnemonic,
        nostr_device_display_name, nostr_device_picture,
        nostr_last_backup_fingerprint, nostr_last_updated, nostr_sync_start,
        nostr_npub_aliases, nostr_npub_profiles
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        account.id,
        account.name,
        account.network,
        account.policyType,
        account.displayIndex,
        keysToJson(account.keys),
        account.keyCount,
        account.keysRequired,
        account.summary.balance,
        account.summary.numberOfAddresses,
        account.summary.numberOfTransactions,
        account.summary.numberOfUtxos,
        account.summary.satsInMempool,
        dateToIso(account.createdAt) ?? new Date().toISOString(),
        dateToIso(account.lastSyncedAt),
        dateToIso(account.lastFullCheckAt),
        account.syncStatus,
        account.syncProgress?.totalTasks ?? null,
        account.syncProgress?.tasksDone ?? null,
        dateToIso(account.birthdayDate),
        account.rpcLastBlockHash ?? null,
        optionalToJson(account.excludedUtxoOutpoints) ?? '[]',
        boolToInt(account.passwordProtected),
        null,
        boolToInt(account.nostr?.autoSync),
        account.nostr?.commonNpub ?? '',
        // Nostr secrets are PIN-encrypted in SecureStore, never SQLite.
        '',
        account.nostr?.deviceNpub ?? null,
        null,
        null,
        account.nostr?.deviceDisplayName ?? null,
        account.nostr?.devicePicture ?? null,
        account.nostr?.lastBackupFingerprint ?? null,
        dateToIso(account.nostr?.lastUpdated),
        dateToIso(account.nostr?.syncStart),
        optionalToJson(account.nostr?.npubAliases) ?? '{}',
        optionalToJson(account.nostr?.npubProfiles) ?? '{}'
      ]
    )

    upsertTransactions(tx, account.id, account.transactions)
    upsertUtxos(tx, account.id, account.utxos)
    upsertAddresses(tx, account.id, account.addresses)
    upsertLabels(tx, account.id, account.labels)
    upsertNostrData(tx, account.id, account.nostr)
  })
}

function updateAccountRow(
  account: Account,
  connectionContext?: NitroSQLiteConnection
) {
  const dbConnection = connectionContext ?? getDb()
  dbConnection.execute(
    `UPDATE accounts SET
      name = ?, network = ?, policy_type = ?, display_index = ?, keys = ?,
      key_count = ?, keys_required = ?,
      balance = ?, num_addresses = ?, num_transactions = ?,
      num_utxos = ?, sats_in_mempool = ?,
      last_synced_at = ?, last_full_check_at = ?, sync_status = ?,
      sync_progress_total = ?, sync_progress_done = ?,
      birthday_date = ?, rpc_last_block_hash = ?,
      excluded_utxo_outpoints = ?, password_protected = ?, locked_data = ?,
      nostr_auto_sync = ?, nostr_common_npub = ?, nostr_common_nsec = ?,
      nostr_device_npub = ?, nostr_device_nsec = ?, nostr_device_mnemonic = ?,
      nostr_device_display_name = ?, nostr_device_picture = ?,
      nostr_last_backup_fingerprint = ?, nostr_last_updated = ?, nostr_sync_start = ?,
      nostr_npub_aliases = ?, nostr_npub_profiles = ?
    WHERE id = ?`,
    [
      account.name,
      account.network,
      account.policyType,
      account.displayIndex,
      keysToJson(account.keys),
      account.keyCount,
      account.keysRequired,
      account.summary.balance,
      account.summary.numberOfAddresses,
      account.summary.numberOfTransactions,
      account.summary.numberOfUtxos,
      account.summary.satsInMempool,
      dateToIso(account.lastSyncedAt),
      dateToIso(account.lastFullCheckAt),
      account.syncStatus,
      account.syncProgress?.totalTasks ?? null,
      account.syncProgress?.tasksDone ?? null,
      dateToIso(account.birthdayDate),
      account.rpcLastBlockHash ?? null,
      optionalToJson(account.excludedUtxoOutpoints) ?? '[]',
      boolToInt(account.passwordProtected),
      null,
      boolToInt(account.nostr?.autoSync),
      account.nostr?.commonNpub ?? '',
      // Nostr secrets are PIN-encrypted in SecureStore, never SQLite.
      '',
      account.nostr?.deviceNpub ?? null,
      null,
      null,
      account.nostr?.deviceDisplayName ?? null,
      account.nostr?.devicePicture ?? null,
      account.nostr?.lastBackupFingerprint ?? null,
      dateToIso(account.nostr?.lastUpdated),
      dateToIso(account.nostr?.syncStart),
      optionalToJson(account.nostr?.npubAliases) ?? '{}',
      optionalToJson(account.nostr?.npubProfiles) ?? '{}',
      account.id
    ]
  )
}

function updateFullAccount(account: Account) {
  if (account.passwordProtected) {
    const vault = getUnlockedVault(account.id)
    // A protected account always has keys; one without them is the name-only
    // stub, and sealing it would overwrite the account's data.
    if (!vault || account.keys.length === 0) {
      updateAccountName(account.id, account.name)
      return
    }
    const envelope = sealAccountData(account, vault.passwordKey)
    writeLockedAccount(account, JSON.stringify(envelope))
    return
  }

  runTransaction((tx) => {
    updateAccountRow(account, tx)

    clearAccountChildData(tx, account.id)
    upsertTransactions(tx, account.id, account.transactions)
    upsertUtxos(tx, account.id, account.utxos)
    upsertAddresses(tx, account.id, account.addresses)
    upsertLabels(tx, account.id, account.labels)
    upsertNostrData(tx, account.id, account.nostr)
  })
}

function deleteAccount(id: string) {
  runTransaction((tx) => {
    tx.execute('DELETE FROM accounts WHERE id = ?', [id])
    scrubAllAccountChildData(tx, id)
  })
  clearMessageState(id)
}

function deleteAllAccounts() {
  runTransaction((tx) => {
    tx.execute('DELETE FROM accounts')

    tx.execute('DELETE FROM transactions')
    tx.execute('DELETE FROM utxos')
    tx.execute('DELETE FROM addresses')
    tx.execute('DELETE FROM address_transactions')
    tx.execute('DELETE FROM address_utxos')
    tx.execute('DELETE FROM labels')
    tx.execute('DELETE FROM branta_payees')
  })
}

function updateAccountName(id: string, name: string) {
  const db = getDb()
  db.execute('UPDATE accounts SET name = ? WHERE id = ?', [name, id])
}

function updateAccountKeys(id: string, keys: Account['keys']) {
  const db = getDb()
  db.execute('UPDATE accounts SET keys = ? WHERE id = ?', [
    keysToJson(keys),
    id
  ])
}

function updateSyncStatus(id: string, syncStatus: Account['syncStatus']) {
  const db = getDb()
  db.execute('UPDATE accounts SET sync_status = ? WHERE id = ?', [
    syncStatus,
    id
  ])
}

function updateLastSyncedAt(id: string, date: Date) {
  const db = getDb()
  db.execute('UPDATE accounts SET last_synced_at = ? WHERE id = ?', [
    dateToIso(date),
    id
  ])
}

function updateDisplayIndexes(indexesData: { id: string; index: number }[]) {
  runTransaction((tx) => {
    for (const { id, index } of indexesData) {
      tx.execute('UPDATE accounts SET display_index = ? WHERE id = ?', [
        index,
        id
      ])
    }
  })
}

export {
  deleteAccount,
  deleteAllAccounts,
  insertAccount,
  insertLockedAccount,
  updateAccountKeys,
  updateAccountName,
  updateDisplayIndexes,
  updateFullAccount,
  updateLastSyncedAt,
  updateSyncStatus,
  writeLockedAccount
}
