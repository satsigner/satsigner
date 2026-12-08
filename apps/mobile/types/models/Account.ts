import { z } from 'zod'

import { MnemonicWordCountSchema, WordListNameSchema } from '@/types/bips/39'
import { LabelSchema } from '@/types/bips/329'
import { AddressSchema } from '@/types/models/Address'
import { NostrAccountSchema } from '@/types/models/Nostr'
import { ScriptVersionTypeSchema } from '@/types/models/Script'
import { TransactionSchema } from '@/types/models/Transaction'
import { UtxoSchema } from '@/types/models/Utxo'
import { NetworkSchema } from '@/types/settings/blockchain'

export const PolicyTypeSchema = z.enum(['singlesig', 'multisig', 'watchonly'])

export const SyncStatusSchema = z.enum([
  'unsynced',
  'synced',
  'queued',
  'syncing',
  'error',
  'timeout'
])

export const SyncProgressSchema = z.object({
  /** Approximate unix time of the block currently being scanned. */
  currentBlockTimeSec: z.number().optional(),
  /** Approximate unix time of the scan start (birthday / start height). */
  scanFromTimeSec: z.number().optional(),
  scope: z.enum(['quick', 'full', 'deep']).optional(),
  tasksDone: z.number(),
  totalTasks: z.number(),
  /** Wallet tx count observed mid-rescan (Bitcoin Core getwalletinfo.txcount). */
  transactionsFound: z.number().optional(),
  unit: z.enum(['blocks', 'addresses']).optional()
})

export const CreationTypeSchema = z.enum([
  'generateMnemonic',
  'importMnemonic',
  'importWif',
  'importDescriptor',
  'importExtendedPub',
  'importAddress'
])

/**
 * An account key's secret, sealed under the account password with
 * AES-256-GCM and a key from the stored KDF. It sits inside the
 * PIN-encrypted secret, so a PIN change re-wraps it without the password.
 */
export const LockedSecretEnvelopeSchema = z.object({
  cipher: z.string().min(1),
  iv: z.string().min(1),
  kdf: z.string().min(1),
  salt: z.string().min(1),
  tag: z.string().min(1),
  v: z.literal(1)
})

export const UnlockedSecretSchema = z.object({
  extendedPublicKey: z.string().optional(),
  externalDescriptor: z.string().optional(),
  fingerprint: z.string().optional(),
  internalDescriptor: z.string().optional(),
  mnemonic: z.string().optional(),
  passphrase: z.string().optional(),
  privateKey: z.string().optional(),
  privateKeyCompressed: z.boolean().optional()
})

export const SecretSchema = UnlockedSecretSchema.extend({
  /** The whole original secret, while the account is password protected. */
  locked: LockedSecretEnvelopeSchema.optional(),
  /**
   * Public receive and change descriptors of a protected singlesig wallet,
   * so it loads, syncs and makes addresses without the password.
   */
  walletDescriptors: z.tuple([z.string(), z.string()]).optional()
})

export const KeyMetaSchema = z.object({
  creationType: CreationTypeSchema.optional(),
  derivationPath: z.string().optional(),
  fingerprint: z.string().optional(),
  index: z.number(),
  mnemonicWordCount: MnemonicWordCountSchema.optional(),
  mnemonicWordList: WordListNameSchema.optional(),
  name: z.string().optional(),
  scriptVersion: ScriptVersionTypeSchema.optional()
})

export const KeySchema = KeyMetaSchema.extend({
  /** Set on DB load, stripped on DB write. */
  accountId: z.string().optional(),
  iv: z.string(),
  secret: z.union([SecretSchema, z.string()])
})

export const DecryptedKeySchema = KeySchema.omit({ secret: true }).extend({
  secret: SecretSchema
})

export const EncryptedKeySecretSchema = z.object({
  iv: z.string(),
  secret: z.string()
})

export const AccountSchema = z.object({
  addresses: z.array(AddressSchema),
  /** User-set wallet birthday. Used as the floor for historical RPC scans. */
  birthdayDate: z.date().optional(),
  createdAt: z.date(),
  displayIndex: z.number(),
  /** Outpoints permanently excluded from coin selection / auto-select. */
  excludedUtxoOutpoints: z.array(z.string()).optional(),
  id: z.string(),
  isSyncing: z.boolean().optional(),
  keyCount: z.number(),
  keys: z.array(KeySchema),
  keysRequired: z.number(),
  labels: z.record(z.string(), LabelSchema),
  /**
   * Last sync that asked about every address. Quick syncs in between only
   * ask about addresses that can still change.
   */
  lastFullCheckAt: z.date().optional(),
  lastSyncedAt: z.date().optional(),
  name: z.string(),
  network: NetworkSchema,
  nostr: NostrAccountSchema,
  /** Mirrors whether the key secrets hold a password envelope, for the UI. */
  passwordProtected: z.boolean().optional(),
  policyType: PolicyTypeSchema,
  /**
   * The block hash returned by the last `listsinceblock` call.
   * Used to make incremental Core wallet syncs fast (only new blocks).
   */
  rpcLastBlockHash: z.string().optional(),
  summary: z.object({
    balance: z.number(),
    numberOfAddresses: z.number(),
    numberOfTransactions: z.number(),
    numberOfUtxos: z.number(),
    satsInMempool: z.number()
  }),
  syncProgress: SyncProgressSchema.optional(),
  syncStatus: SyncStatusSchema,
  transactions: z.array(TransactionSchema),
  utxos: z.array(UtxoSchema)
})

export const DecryptedAccountSchema = AccountSchema.omit({ keys: true }).extend(
  {
    keys: z.array(DecryptedKeySchema)
  }
)

export type Account = z.infer<typeof AccountSchema>
export type CreationType = z.infer<typeof CreationTypeSchema>
export type DecryptedAccount = z.infer<typeof DecryptedAccountSchema>
export type DecryptedKey = z.infer<typeof DecryptedKeySchema>
export type EncryptedKeySecret = z.infer<typeof EncryptedKeySecretSchema>
export type LockedSecretEnvelope = z.infer<typeof LockedSecretEnvelopeSchema>
export type UnlockedSecret = z.infer<typeof UnlockedSecretSchema>
export type Key = z.infer<typeof KeySchema>
export type KeyMeta = z.infer<typeof KeyMetaSchema>
export type PolicyType = z.infer<typeof PolicyTypeSchema>
export type Secret = z.infer<typeof SecretSchema>
export type SyncProgress = z.infer<typeof SyncProgressSchema>
export type SyncStatus = z.infer<typeof SyncStatusSchema>
