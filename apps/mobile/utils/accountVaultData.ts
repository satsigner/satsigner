import { z } from 'zod'

import { MAX_ACCOUNT_KEY_SLOTS } from '@/config/auth'
import { LabelSchema } from '@/types/bips/329'
import type { Label } from '@/types/bips/329'
import {
  KeyMetaSchema,
  PolicyTypeSchema,
  SyncStatusSchema
} from '@/types/models/Account'
import type { Account, Key, LockedSecretEnvelope } from '@/types/models/Account'
import { AddressSchema } from '@/types/models/Address'
import { NostrAccountSchema } from '@/types/models/Nostr'
import { TransactionSchema } from '@/types/models/Transaction'
import { UtxoSchema } from '@/types/models/Utxo'
import {
  openEnvelopeString,
  sealEnvelope
} from '@/utils/accountPasswordEnvelope'
import type { PasswordKey } from '@/utils/accountPasswordEnvelope'
import { toRestoredSyncStatus } from '@/utils/accountSync'

const LockedTransactionSchema = TransactionSchema.extend({
  timestamp: z.coerce.date().optional()
})

const LockedUtxoSchema = UtxoSchema.extend({
  timestamp: z.coerce.date().optional()
})

const LockedLabelSchema = LabelSchema.extend({
  time: z.coerce.date().optional()
})

const LockedNostrAccountSchema = NostrAccountSchema.extend({
  lastUpdated: z.coerce.date(),
  syncStart: z.coerce.date()
})

const LockedAccountDataSchema = z.object({
  addresses: z.array(AddressSchema),
  birthdayDate: z.coerce.date().optional(),
  excludedUtxoOutpoints: z.array(z.string()).optional(),
  keyCount: z.number(),
  keys: z.array(KeyMetaSchema),
  keysRequired: z.number(),
  labels: z.record(z.string(), LockedLabelSchema),
  lastFullCheckAt: z.coerce.date().optional(),
  lastSyncedAt: z.coerce.date().optional(),
  nostr: LockedNostrAccountSchema,
  policyType: PolicyTypeSchema,
  rpcLastBlockHash: z.string().optional(),
  summary: z.object({
    balance: z.number(),
    numberOfAddresses: z.number(),
    numberOfTransactions: z.number(),
    numberOfUtxos: z.number(),
    satsInMempool: z.number()
  }),
  syncStatus: SyncStatusSchema,
  transactions: z.array(LockedTransactionSchema),
  utxos: z.array(LockedUtxoSchema)
})

type LockedAccountData = z.infer<typeof LockedAccountDataSchema>

type LockedAccountStubBase = Pick<
  Account,
  'createdAt' | 'displayIndex' | 'id' | 'name' | 'network'
>

const EMPTY_NOSTR_EPOCH = new Date(0)

function createEmptyNostrAccount(): Account['nostr'] {
  return {
    autoSync: false,
    commonNpub: '',
    commonNsec: '',
    deviceNpub: '',
    deviceNsec: '',
    dms: [],
    lastUpdated: EMPTY_NOSTR_EPOCH,
    relays: [],
    syncStart: EMPTY_NOSTR_EPOCH,
    trustedMemberDevices: []
  }
}

/**
 * Name-only locked stub exposed while a password-protected account is locked.
 * Holds no descriptors, xpubs, fingerprints, balances, addresses, transactions
 * or labels.
 */
function createLockedAccountStub(base: LockedAccountStubBase): Account {
  return {
    addresses: [],
    createdAt: base.createdAt,
    displayIndex: base.displayIndex,
    id: base.id,
    keyCount: 0,
    keys: [],
    keysRequired: 0,
    labels: {},
    name: base.name,
    network: base.network,
    nostr: createEmptyNostrAccount(),
    passwordProtected: true,
    policyType: 'singlesig',
    summary: {
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'unsynced',
    transactions: [],
    utxos: []
  }
}

/** Whether only the name-only stub of a password-protected account is loaded. */
function isLockedAccountStub(
  account: Pick<Account, 'keys' | 'passwordProtected'>
): boolean {
  return Boolean(account.passwordProtected) && account.keys.length === 0
}

/**
 * How many key secret slots an account may hold in secure storage. A locked
 * stub hides its key count, so every slot it could use is covered.
 */
function getStoredKeySlotCount(
  account: Pick<Account, 'keys' | 'passwordProtected'>
): number {
  return isLockedAccountStub(account)
    ? MAX_ACCOUNT_KEY_SLOTS
    : account.keys.length
}

function stripKeySecret(key: Key) {
  const { accountId: _a, iv: _iv, secret: _s, ...meta } = key
  return meta
}

function extractLockedAccountData(account: Account): LockedAccountData {
  // Never store Nostr secret keys inside SQLite locked_data; they stay in SecureStore.
  const sanitizedNostr: Account['nostr'] = {
    ...account.nostr,
    commonNsec: '',
    deviceMnemonic: undefined,
    deviceNsec: ''
  }

  return {
    addresses: account.addresses,
    birthdayDate: account.birthdayDate,
    excludedUtxoOutpoints: account.excludedUtxoOutpoints,
    keyCount: account.keyCount,
    keys: account.keys.map(stripKeySecret),
    keysRequired: account.keysRequired,
    labels: account.labels,
    lastFullCheckAt: account.lastFullCheckAt,
    lastSyncedAt: account.lastSyncedAt,
    nostr: sanitizedNostr,
    policyType: account.policyType,
    rpcLastBlockHash: account.rpcLastBlockHash,
    summary: account.summary,
    syncStatus: account.syncStatus,
    transactions: account.transactions,
    utxos: account.utxos
  }
}

function sealAccountData(
  account: Account,
  passwordKey: PasswordKey
): LockedSecretEnvelope {
  const payload = extractLockedAccountData(account)
  return sealEnvelope(JSON.stringify(payload), passwordKey)
}

function openAccountData(
  envelope: LockedSecretEnvelope,
  key: string
): LockedAccountData | null {
  const plaintext = openEnvelopeString(envelope, key)
  if (plaintext === null) {
    return null
  }
  try {
    const parsed = LockedAccountDataSchema.safeParse(JSON.parse(plaintext))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function hydrateUnlockedAccount(
  stub: LockedAccountStubBase,
  data: LockedAccountData
): Account {
  const labels: Record<string, Label> = { ...data.labels }
  const keys: Key[] = data.keys.map((meta) => ({
    ...meta,
    accountId: stub.id,
    iv: '',
    secret: ''
  }))

  return {
    addresses: data.addresses,
    birthdayDate: data.birthdayDate,
    createdAt: stub.createdAt,
    displayIndex: stub.displayIndex,
    excludedUtxoOutpoints: data.excludedUtxoOutpoints,
    id: stub.id,
    keyCount: data.keyCount,
    keys,
    keysRequired: data.keysRequired,
    labels,
    lastFullCheckAt: data.lastFullCheckAt,
    lastSyncedAt: data.lastSyncedAt,
    name: stub.name,
    network: stub.network,
    nostr: data.nostr,
    passwordProtected: true,
    policyType: data.policyType,
    rpcLastBlockHash: data.rpcLastBlockHash,
    summary: data.summary,
    syncStatus: toRestoredSyncStatus(data.syncStatus, data.lastSyncedAt),
    transactions: data.transactions,
    utxos: data.utxos
  }
}

export {
  createLockedAccountStub,
  extractLockedAccountData,
  getStoredKeySlotCount,
  isLockedAccountStub,
  hydrateUnlockedAccount,
  type LockedAccountData,
  LockedAccountDataSchema,
  type LockedAccountStubBase,
  openAccountData,
  sealAccountData
}
