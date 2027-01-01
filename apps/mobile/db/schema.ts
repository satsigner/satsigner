import type { NitroSQLiteConnection } from 'react-native-nitro-sqlite'

const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  network TEXT NOT NULL,
  policy_type TEXT NOT NULL,
  keys TEXT NOT NULL,
  key_count INTEGER NOT NULL DEFAULT 1,
  keys_required INTEGER NOT NULL DEFAULT 1,
  balance INTEGER NOT NULL DEFAULT 0,
  num_addresses INTEGER NOT NULL DEFAULT 0,
  num_transactions INTEGER NOT NULL DEFAULT 0,
  num_utxos INTEGER NOT NULL DEFAULT 0,
  sats_in_mempool INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_synced_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'unsynced',
  sync_progress_total INTEGER,
  sync_progress_done INTEGER,
  nostr_auto_sync INTEGER NOT NULL DEFAULT 0,
  nostr_common_npub TEXT NOT NULL DEFAULT '',
  nostr_common_nsec TEXT NOT NULL DEFAULT '',
  nostr_device_npub TEXT DEFAULT '',
  nostr_device_nsec TEXT DEFAULT '',
  nostr_device_display_name TEXT,
  nostr_device_picture TEXT,
  nostr_last_backup_fingerprint TEXT,
  nostr_last_updated TEXT,
  nostr_sync_start TEXT,
  nostr_npub_aliases TEXT DEFAULT '{}',
  nostr_npub_profiles TEXT DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  received INTEGER NOT NULL DEFAULT 0,
  timestamp TEXT,
  block_height INTEGER,
  address TEXT,
  label TEXT DEFAULT '',
  fee INTEGER,
  size INTEGER,
  vsize INTEGER,
  weight INTEGER,
  version INTEGER,
  lock_time INTEGER,
  lock_time_enabled INTEGER NOT NULL DEFAULT 0,
  raw TEXT,
  prices TEXT DEFAULT '{}',
  PRIMARY KEY (id, account_id)
);

CREATE TABLE IF NOT EXISTS tx_inputs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  input_index INTEGER NOT NULL,
  prev_txid TEXT NOT NULL,
  prev_vout INTEGER NOT NULL,
  sequence INTEGER NOT NULL,
  script_sig TEXT,
  witness TEXT,
  value INTEGER,
  label TEXT,
  FOREIGN KEY (tx_id, account_id) REFERENCES transactions(id, account_id) ON DELETE CASCADE,
  UNIQUE (tx_id, account_id, input_index)
);

CREATE TABLE IF NOT EXISTS tx_outputs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  output_index INTEGER NOT NULL,
  value INTEGER NOT NULL,
  address TEXT NOT NULL,
  script TEXT,
  label TEXT,
  FOREIGN KEY (tx_id, account_id) REFERENCES transactions(id, account_id) ON DELETE CASCADE,
  UNIQUE (tx_id, account_id, output_index)
);

CREATE TABLE IF NOT EXISTS utxos (
  txid TEXT NOT NULL,
  vout INTEGER NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  value INTEGER NOT NULL,
  timestamp TEXT,
  label TEXT DEFAULT '',
  address_to TEXT,
  keychain TEXT NOT NULL,
  script TEXT,
  PRIMARY KEY (txid, vout, account_id)
);

CREATE TABLE IF NOT EXISTS addresses (
  address TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  label TEXT DEFAULT '',
  derivation_path TEXT,
  addr_index INTEGER,
  keychain TEXT,
  network TEXT,
  script_version TEXT,
  utxo_count INTEGER NOT NULL DEFAULT 0,
  tx_count INTEGER NOT NULL DEFAULT 0,
  balance INTEGER NOT NULL DEFAULT 0,
  sats_in_mempool INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (address, account_id)
);

CREATE TABLE IF NOT EXISTS address_transactions (
  address TEXT NOT NULL,
  account_id TEXT NOT NULL,
  tx_id TEXT NOT NULL,
  PRIMARY KEY (address, account_id, tx_id)
);

CREATE TABLE IF NOT EXISTS address_utxos (
  address TEXT NOT NULL,
  account_id TEXT NOT NULL,
  utxo_ref TEXT NOT NULL,
  PRIMARY KEY (address, account_id, utxo_ref)
);

CREATE TABLE IF NOT EXISTS labels (
  ref TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  label TEXT NOT NULL,
  fee INTEGER,
  fmv TEXT,
  height INTEGER,
  heights TEXT,
  keypath TEXT,
  origin TEXT,
  rate TEXT,
  spendable INTEGER,
  time TEXT,
  value INTEGER,
  PRIMARY KEY (ref, account_id)
);

CREATE TABLE IF NOT EXISTS tags (tag TEXT PRIMARY KEY NOT NULL);

CREATE TABLE IF NOT EXISTS nostr_dms (
  id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event TEXT NOT NULL DEFAULT '',
  label INTEGER NOT NULL DEFAULT 0,
  content_description TEXT DEFAULT '',
  content_created_at INTEGER,
  content_pubkey TEXT,
  pending INTEGER NOT NULL DEFAULT 0,
  read INTEGER,
  PRIMARY KEY (id, account_id)
);

CREATE TABLE IF NOT EXISTS nostr_relays (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  PRIMARY KEY (account_id, url)
);

CREATE TABLE IF NOT EXISTS nostr_trusted_devices (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  device_npub TEXT NOT NULL,
  PRIMARY KEY (account_id, device_npub)
);

CREATE INDEX IF NOT EXISTS idx_transactions_account ON transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_utxos_account ON utxos(account_id);
CREATE INDEX IF NOT EXISTS idx_utxos_address ON utxos(address_to, account_id);
CREATE INDEX IF NOT EXISTS idx_addresses_account ON addresses(account_id);
CREATE INDEX IF NOT EXISTS idx_labels_account ON labels(account_id);
CREATE INDEX IF NOT EXISTS idx_labels_type ON labels(type, account_id);
CREATE INDEX IF NOT EXISTS idx_tx_outputs_address ON tx_outputs(address, account_id);
CREATE INDEX IF NOT EXISTS idx_tx_inputs_prev ON tx_inputs(prev_txid, prev_vout, account_id);
CREATE INDEX IF NOT EXISTS idx_nostr_dms_account ON nostr_dms(account_id);
CREATE INDEX IF NOT EXISTS idx_nostr_dms_unread ON nostr_dms(account_id, read) WHERE read = 0;
`

function getSchemaVersion(db: NitroSQLiteConnection): number {
  try {
    const row = db
      .execute<{ version: number }>(
        'SELECT version FROM schema_version LIMIT 1'
      )
      .rows.item(0)
    if (row) {
      return row.version
    }
  } catch {
    // Table doesn't exist yet
  }
  return 0
}

function setSchemaVersion(db: NitroSQLiteConnection, version: number) {
  db.execute('DELETE FROM schema_version')
  db.execute('INSERT INTO schema_version (version) VALUES (?)', [version])
}

const SCHEMA_V2 = `
CREATE TABLE IF NOT EXISTS nostr_event_cache (
  event_id   TEXT PRIMARY KEY,
  kind       INTEGER NOT NULL,
  pubkey     TEXT NOT NULL,
  content    TEXT NOT NULL,
  tags_json  TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  cached_at  INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  is_own     INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_nec_kind_pubkey ON nostr_event_cache(kind, pubkey);
CREATE INDEX IF NOT EXISTS idx_nec_prune ON nostr_event_cache(is_own, cached_at);

CREATE TABLE IF NOT EXISTS nostr_profile_cache (
  pubkey       TEXT PRIMARY KEY,
  display_name TEXT,
  picture      TEXT,
  nip05        TEXT,
  lud16        TEXT,
  event_id     TEXT,
  created_at   INTEGER NOT NULL,
  cached_at    INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
`

const SCHEMA_V3 = `
ALTER TABLE nostr_profile_cache ADD COLUMN banner TEXT
`

// No foreign key on account_id: ark accounts live in the MMKV-backed ark
// store, not in the SQLite accounts table.
const SCHEMA_V4 = `
CREATE TABLE IF NOT EXISTS ark_labels (
  ref TEXT NOT NULL,
  account_id TEXT NOT NULL,
  type TEXT NOT NULL,
  label TEXT NOT NULL,
  PRIMARY KEY (ref, account_id)
);

CREATE INDEX IF NOT EXISTS idx_ark_labels_account ON ark_labels(account_id);
`

const SCHEMA_V5 = `
ALTER TABLE accounts ADD COLUMN birthday_date TEXT;
ALTER TABLE accounts ADD COLUMN rpc_last_block_hash TEXT
`

const SCHEMA_V6 = `
ALTER TABLE accounts ADD COLUMN nostr_device_mnemonic TEXT
`

// Junction tables are read by (account_id, address) but their primary keys lead
// with `address`, so those lookups could not use the PK prefix. The orphan
// deletes clean up rows left behind before clearAccountChildData removed them.
const SCHEMA_V7 = `
CREATE INDEX IF NOT EXISTS idx_addr_txs ON address_transactions(account_id, address);
CREATE INDEX IF NOT EXISTS idx_addr_utxos ON address_utxos(account_id, address);

DELETE FROM address_transactions WHERE (address, account_id) NOT IN
  (SELECT address, account_id FROM addresses);
DELETE FROM address_utxos WHERE (address, account_id) NOT IN
  (SELECT address, account_id FROM addresses)
`

const SCHEMA_V8 = `
ALTER TABLE accounts ADD COLUMN excluded_utxo_outpoints TEXT DEFAULT '[]'
`

// Person-to-person DM history for the nostr identity chat (NIP-04 + NIP-17).
// Content is stored as local plaintext; the envelope-encrypted variant lands
// with the chat plan's storage hardening phase.
const SCHEMA_V9 = `
CREATE TABLE IF NOT EXISTS nostr_chat_messages (
  id TEXT NOT NULL,
  identity_npub TEXT NOT NULL,
  peer_pubkey TEXT NOT NULL,
  protocol TEXT NOT NULL,
  direction TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (id, identity_npub)
);

CREATE INDEX IF NOT EXISTS idx_ncm_thread
  ON nostr_chat_messages(identity_npub, protocol, peer_pubkey, created_at);
CREATE INDEX IF NOT EXISTS idx_ncm_unread
  ON nostr_chat_messages(identity_npub, read) WHERE read = 0
`

// Existing accounts default to 0 so they keep sorting before newly created
// accounts, which are assigned the 1000 sentinel in the account builder store.
const SCHEMA_V10 = `
ALTER TABLE accounts ADD COLUMN display_index INTEGER NOT NULL DEFAULT 0
`

// Nostr dedupe state moves out of the persisted zustand store (rewritten in
// full on every event) into one table. `scope` is an account id for device
// sync, or `chat:<npub>` for identity chat gift wraps already decrypted.
// Zap receipts are signed by the LNURL server, so the zapped pubkey (p tag)
// is stored separately to look receipts up without parsing tags in JS.
const SCHEMA_V11 = `
CREATE TABLE IF NOT EXISTS nostr_processed_events (
  scope TEXT NOT NULL,
  event_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (scope, event_id)
);

CREATE INDEX IF NOT EXISTS idx_npe_scope_created
  ON nostr_processed_events(scope, created_at);

ALTER TABLE nostr_event_cache ADD COLUMN target_pubkey TEXT;

CREATE INDEX IF NOT EXISTS idx_nec_kind_target_created
  ON nostr_event_cache(kind, target_pubkey, created_at);
CREATE INDEX IF NOT EXISTS idx_nec_kind_pubkey_created
  ON nostr_event_cache(kind, pubkey, created_at)
`

// Chat replies (NIP-17 `e` tag), ids of the gift wraps we published (to ask
// relays to drop them later; wrap ids are public), and tombstones so a relay
// replaying a deleted message cannot bring it back. `scope` follows
// nostr_processed_events: an account id, or `chat:<npub>`.
const SCHEMA_V12 = `
ALTER TABLE nostr_dms ADD COLUMN reply_to_id TEXT;
ALTER TABLE nostr_chat_messages ADD COLUMN reply_to_id TEXT;

CREATE TABLE IF NOT EXISTS nostr_message_wraps (
  scope TEXT NOT NULL,
  message_id TEXT NOT NULL,
  wrap_id TEXT NOT NULL,
  recipient_pubkey TEXT NOT NULL,
  PRIMARY KEY (scope, wrap_id)
);

CREATE INDEX IF NOT EXISTS idx_nmw_message
  ON nostr_message_wraps(scope, message_id);

CREATE TABLE IF NOT EXISTS nostr_deleted_messages (
  scope TEXT NOT NULL,
  message_id TEXT NOT NULL,
  author TEXT NOT NULL,
  deleted_at INTEGER NOT NULL,
  PRIMARY KEY (scope, message_id)
)
`

// NIP-25 reactions to NIP-17 chat messages, kept apart from the thread rows.
// `id` is the reaction rumor's id: a later gift-wrapped kind 5 names it.
const SCHEMA_V13 = `
CREATE TABLE IF NOT EXISTS nostr_chat_reactions (
  id TEXT NOT NULL,
  identity_npub TEXT NOT NULL,
  message_id TEXT NOT NULL,
  author TEXT NOT NULL,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (id, identity_npub)
);

CREATE INDEX IF NOT EXISTS idx_ncr_message
  ON nostr_chat_reactions(identity_npub, message_id)
`

const SCHEMA_V14 = `
ALTER TABLE accounts ADD COLUMN last_full_check_at TEXT;
UPDATE accounts SET last_full_check_at = last_synced_at
  WHERE last_full_check_at IS NULL AND last_synced_at IS NOT NULL
`

// Parallel NIP-17 sessions with one peer. '' is the default session, so every
// existing row keeps its thread. The sessions table keeps the title and
// archive flag, and lets a session exist before its first message. A title
// the user set or cleared is locked, so a peer's late subject can't change it.
const SCHEMA_V15 = `
ALTER TABLE nostr_chat_messages ADD COLUMN session_id TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_ncm_session_thread
  ON nostr_chat_messages(identity_npub, protocol, peer_pubkey, session_id, created_at);

CREATE TABLE IF NOT EXISTS nostr_chat_sessions (
  identity_npub TEXT NOT NULL,
  peer_pubkey TEXT NOT NULL,
  session_id TEXT NOT NULL,
  title TEXT,
  title_locked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (identity_npub, peer_pubkey, session_id)
)
`

// NIP-46 requests a peer sent in a chat session, to be signed later. One
// chat message is one batch. `result` keeps the signed answer so a resend
// after a failed publish never signs again; nothing secret is stored.
const SCHEMA_V16 = `
CREATE TABLE IF NOT EXISTS nostr_sign_requests (
  identity_npub TEXT NOT NULL,
  peer_pubkey TEXT NOT NULL,
  session_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  method TEXT NOT NULL,
  params TEXT NOT NULL,
  label TEXT,
  status TEXT NOT NULL,
  result TEXT,
  error TEXT,
  answered INTEGER NOT NULL DEFAULT 0,
  requested_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (identity_npub, message_id, request_id)
);

CREATE INDEX IF NOT EXISTS idx_nsr_session
  ON nostr_sign_requests(identity_npub, peer_pubkey, session_id, status)
`

// What an agent peer reports. Each reply may carry its cost and model (JSON
// copied from validated rumor tags). The session state table keeps the
// newest document per session and author.
const SCHEMA_V17 = `
ALTER TABLE nostr_chat_messages ADD COLUMN agent_cost TEXT;
ALTER TABLE nostr_chat_messages ADD COLUMN agent_model TEXT;

CREATE TABLE IF NOT EXISTS nostr_chat_session_states (
  identity_npub TEXT NOT NULL,
  peer_pubkey TEXT NOT NULL,
  session_id TEXT NOT NULL,
  author TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (identity_npub, peer_pubkey, session_id, author)
)
`

const SCHEMA_V18 = `
CREATE TABLE IF NOT EXISTS branta_payees (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  tx_id TEXT NOT NULL,
  name TEXT NOT NULL,
  logo_url TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  verify_url TEXT NOT NULL,
  parent_logo_url TEXT,
  PRIMARY KEY (account_id, tx_id)
);

CREATE INDEX IF NOT EXISTS idx_branta_payees_account ON branta_payees(account_id)
`

// Password-protected accounts keep all data except id/name/network/order inside
// `locked_data` (AES-256-GCM envelope keyed by the account password).
const SCHEMA_V19 = `
ALTER TABLE accounts ADD COLUMN password_protected INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN locked_data TEXT
`

const SCHEMA_V20 = `
ALTER TABLE nostr_profile_cache ADD COLUMN about TEXT
`

const SCHEMAS = [
  SCHEMA_V1,
  SCHEMA_V2,
  SCHEMA_V3,
  SCHEMA_V4,
  SCHEMA_V5,
  SCHEMA_V6,
  SCHEMA_V7,
  SCHEMA_V8,
  SCHEMA_V9,
  SCHEMA_V10,
  SCHEMA_V11,
  SCHEMA_V12,
  SCHEMA_V13,
  SCHEMA_V14,
  SCHEMA_V15,
  SCHEMA_V16,
  SCHEMA_V17,
  SCHEMA_V18,
  SCHEMA_V19,
  SCHEMA_V20
]
const CURRENT_VERSION = SCHEMAS.length

function isBenignMigrationError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return (
    /duplicate column name/i.test(message) || /already exists/i.test(message)
  )
}

function runSchemaStatements(db: NitroSQLiteConnection, schema: string) {
  const statements = schema
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
  for (const statement of statements) {
    try {
      db.execute(statement)
    } catch (error) {
      // Replaying ALTERs when schema_version is wrong must not block later
      // migrations (e.g. V6 after a false V5 re-run).
      if (!isBenignMigrationError(error)) {
        throw error
      }
    }
  }
}

function tableHasColumn(
  db: NitroSQLiteConnection,
  table: string,
  column: string
): boolean {
  const { results } = db.execute(`PRAGMA table_info(${table})`)
  return (results ?? []).some((row) => row.name === column)
}

/** Additive columns that must exist even if schema_version is ahead/out of sync. */
function ensureAccountsColumns(db: NitroSQLiteConnection) {
  const columns: [string, string][] = [
    ['birthday_date', 'TEXT'],
    ['rpc_last_block_hash', 'TEXT'],
    ['nostr_device_mnemonic', 'TEXT'],
    ['excluded_utxo_outpoints', "TEXT DEFAULT '[]'"],
    ['display_index', 'INTEGER NOT NULL DEFAULT 0'],
    ['last_full_check_at', 'TEXT'],
    ['password_protected', 'INTEGER NOT NULL DEFAULT 0'],
    ['locked_data', 'TEXT']
  ]
  for (const [column, sqlType] of columns) {
    if (tableHasColumn(db, 'accounts', column)) {
      continue
    }
    db.execute(`ALTER TABLE accounts ADD COLUMN ${column} ${sqlType}`)
  }
}

function runMigrations(db: NitroSQLiteConnection) {
  const currentVersion = getSchemaVersion(db)

  if (currentVersion < CURRENT_VERSION) {
    for (const [index, schema] of SCHEMAS.entries()) {
      const version = index + 1
      if (currentVersion >= version) {
        continue
      }
      runSchemaStatements(db, schema)
      setSchemaVersion(db, version)
    }
  }

  // Always verify critical columns — Fast Refresh / version skew can leave
  // schema_version ahead of the real table shape.
  ensureAccountsColumns(db)
}

export { CURRENT_VERSION as DB_SCHEMA_VERSION, getSchemaVersion, runMigrations }
