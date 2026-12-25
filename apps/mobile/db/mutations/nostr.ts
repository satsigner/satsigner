import type {
  NitroSQLiteConnection,
  SQLiteValue
} from 'react-native-nitro-sqlite'

import type { NostrAccount, NostrDM } from '@/types/models/Nostr'

import { getDb, runTransaction } from '../connection'
import { boolToInt, dateToIso, optionalToJson } from '../mappers'

type TransactionContext = NitroSQLiteConnection

function clearNostrData(tx: TransactionContext, accountId: string) {
  tx.execute('DELETE FROM nostr_dms WHERE account_id = ?', [accountId])
  tx.execute('DELETE FROM nostr_relays WHERE account_id = ?', [accountId])
  tx.execute('DELETE FROM nostr_trusted_devices WHERE account_id = ?', [
    accountId
  ])
}

function upsertNostrData(
  tx: TransactionContext,
  accountId: string,
  nostr: NostrAccount
) {
  if (!nostr) {
    return
  }

  replaceAllDms(tx, accountId, nostr.dms)
  replaceRelays(tx, accountId, nostr.relays)
  replaceTrustedDevices(tx, accountId, nostr.trustedMemberDevices)
}

function markDmsAsRead(accountId: string) {
  const db = getDb()
  db.execute(
    'UPDATE nostr_dms SET read = 1 WHERE account_id = ? AND read = 0',
    [accountId]
  )
}

type DmInsertVerb = 'INSERT' | 'INSERT OR IGNORE'

type NostrDmStatusPatch = Partial<Pick<NostrDM, 'pending' | 'read'>>

function executeDmInsert(
  tx: TransactionContext,
  accountId: string,
  dm: NostrDM,
  verb: DmInsertVerb
) {
  tx.execute(
    `${verb} INTO nostr_dms (
      id, account_id, author, created_at, description, event, label,
      content_description, content_created_at, content_pubkey, pending, read,
      reply_to_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      dm.id,
      accountId,
      dm.author,
      dm.created_at,
      dm.description,
      dm.event,
      dm.label,
      dm.content?.description ?? '',
      dm.content?.created_at ?? null,
      dm.content?.pubkey ?? null,
      boolToInt(dm.pending),
      dm.read === undefined ? null : boolToInt(dm.read),
      dm.replyToId ?? null
    ]
  )
}

/** Appends DMs in one transaction; DMs already stored (same id) are kept. */
function insertDms(accountId: string, dms: NostrDM[]) {
  if (dms.length === 0) {
    return
  }
  runTransaction((tx) => {
    for (const dm of dms) {
      executeDmInsert(tx, accountId, dm, 'INSERT OR IGNORE')
    }
  })
}

function updateDmStatus(
  accountId: string,
  dmId: string,
  patch: NostrDmStatusPatch
) {
  const updates: string[] = []
  const params: SQLiteValue[] = []
  if (patch.pending !== undefined) {
    updates.push('pending = ?')
    params.push(boolToInt(patch.pending))
  }
  if (patch.read !== undefined) {
    updates.push('read = ?')
    params.push(boolToInt(patch.read))
  }
  if (updates.length === 0) {
    return
  }
  getDb().execute(
    `UPDATE nostr_dms SET ${updates.join(', ')} WHERE account_id = ? AND id = ?`,
    [...params, accountId, dmId]
  )
}

function deleteDms(accountId: string, dmIds: string[]) {
  runTransaction((tx) => {
    for (const dmId of dmIds) {
      tx.execute('DELETE FROM nostr_dms WHERE account_id = ? AND id = ?', [
        accountId,
        dmId
      ])
    }
  })
}

/** Swaps an optimistic (pending) DM for the relay copy of the same message. */
function replaceDm(accountId: string, previousId: string, dm: NostrDM) {
  runTransaction((tx) => {
    tx.execute('DELETE FROM nostr_dms WHERE account_id = ? AND id = ?', [
      accountId,
      previousId
    ])
    executeDmInsert(tx, accountId, dm, 'INSERT OR IGNORE')
  })
}

function replaceRelays(
  tx: TransactionContext,
  accountId: string,
  relays: string[]
) {
  tx.execute('DELETE FROM nostr_relays WHERE account_id = ?', [accountId])
  for (const url of relays) {
    tx.execute('INSERT INTO nostr_relays (account_id, url) VALUES (?, ?)', [
      accountId,
      url
    ])
  }
}

function replaceTrustedDevices(
  tx: TransactionContext,
  accountId: string,
  npubs: string[]
) {
  tx.execute('DELETE FROM nostr_trusted_devices WHERE account_id = ?', [
    accountId
  ])
  for (const npub of npubs) {
    tx.execute(
      'INSERT INTO nostr_trusted_devices (account_id, device_npub) VALUES (?, ?)',
      [accountId, npub]
    )
  }
}

function replaceAllDms(
  tx: TransactionContext,
  accountId: string,
  dms: NostrDM[]
) {
  tx.execute('DELETE FROM nostr_dms WHERE account_id = ?', [accountId])
  for (const dm of dms) {
    executeDmInsert(tx, accountId, dm, 'INSERT OR IGNORE')
  }
}

function updateAccountNostr(accountId: string, nostr: Partial<NostrAccount>) {
  const updates: string[] = []
  const params: SQLiteValue[] = []

  if (nostr.autoSync !== undefined) {
    updates.push('nostr_auto_sync = ?')
    params.push(boolToInt(nostr.autoSync))
  }
  if (nostr.commonNpub !== undefined) {
    updates.push('nostr_common_npub = ?')
    params.push(nostr.commonNpub)
  }
  if (nostr.commonNsec !== undefined) {
    // Clear any legacy plaintext; ciphertext lives in SecureStore.
    updates.push('nostr_common_nsec = ?')
    params.push('')
  }
  if (nostr.deviceNpub !== undefined) {
    updates.push('nostr_device_npub = ?')
    params.push(nostr.deviceNpub)
  }
  if (nostr.deviceNsec !== undefined) {
    updates.push('nostr_device_nsec = ?')
    params.push(null)
  }
  if (nostr.deviceMnemonic !== undefined) {
    updates.push('nostr_device_mnemonic = ?')
    params.push(null)
  }
  // These four can be cleared: a key that is present but undefined empties it.
  if ('deviceDisplayName' in nostr) {
    updates.push('nostr_device_display_name = ?')
    params.push(nostr.deviceDisplayName ?? null)
  }
  if ('devicePicture' in nostr) {
    updates.push('nostr_device_picture = ?')
    params.push(nostr.devicePicture ?? null)
  }
  if (nostr.lastBackupFingerprint !== undefined) {
    updates.push('nostr_last_backup_fingerprint = ?')
    params.push(nostr.lastBackupFingerprint)
  }
  if (nostr.lastUpdated !== undefined) {
    updates.push('nostr_last_updated = ?')
    params.push(dateToIso(nostr.lastUpdated))
  }
  if (nostr.syncStart !== undefined) {
    updates.push('nostr_sync_start = ?')
    params.push(dateToIso(nostr.syncStart))
  }
  if ('npubAliases' in nostr) {
    updates.push('nostr_npub_aliases = ?')
    params.push(optionalToJson(nostr.npubAliases) ?? '{}')
  }
  if ('npubProfiles' in nostr) {
    updates.push('nostr_npub_profiles = ?')
    params.push(optionalToJson(nostr.npubProfiles) ?? '{}')
  }

  runTransaction((tx) => {
    if (updates.length > 0) {
      tx.execute(`UPDATE accounts SET ${updates.join(', ')} WHERE id = ?`, [
        ...params,
        accountId
      ])
    }
    if (nostr.relays !== undefined) {
      replaceRelays(tx, accountId, nostr.relays)
    }
    if (nostr.trustedMemberDevices !== undefined) {
      replaceTrustedDevices(tx, accountId, nostr.trustedMemberDevices)
    }
    if (nostr.dms !== undefined) {
      // Full replacement (clear / restore); incremental writes use insertDms.
      replaceAllDms(tx, accountId, nostr.dms)
    }
  })
}

export {
  clearNostrData,
  deleteDms,
  insertDms,
  markDmsAsRead,
  replaceDm,
  updateAccountNostr,
  updateDmStatus,
  upsertNostrData
}
export type { NostrDmStatusPatch }
