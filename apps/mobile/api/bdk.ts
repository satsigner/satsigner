import * as FileSystem from 'expo-file-system/legacy'
import {
  BdkElectrumClient,
  BdkEsploraClient,
  BdkPsbtParams,
  BdkRpcClient,
  BdkTxBuilder,
  BdkWallet,
  createPublicDescriptor,
  DescriptorTemplate,
  KeychainKind,
  Psbt,
  SelectionStrategy,
  walletNameFromDescriptor
} from 'react-native-bdk-sdk'
import type {
  AddressInfo,
  Network,
  PsbtLike,
  SyncScriptsRequest
} from 'react-native-bdk-sdk'

import { assertElectrumReachable } from '@/api/electrumReachability'
import { recordNetworkOperation } from '@/api/networkLog/recorder'
import { BDK_PROGRESS_THROTTLE_MS } from '@/constants/bdk'
import {
  BTC_DECIMALS,
  SATS_PER_BITCOIN,
  SEQUENCE_FINAL,
  SEQUENCE_LOCKTIME_NO_RBF,
  SEQUENCE_RBF
} from '@/constants/btc'
import {
  BDK_ELECTRUM_BATCH_SIZE,
  BDK_ESPLORA_PARALLEL_REQUESTS,
  SYNC_CANCELLED_ERROR
} from '@/constants/sync'
import type { Account, Key, Secret } from '@/types/models/Account'
import type { FeeReplacementRecipient } from '@/types/models/FeeReplacement'
import type { Output } from '@/types/models/Output'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type {
  Backend,
  Network as BlockchainNetwork,
  RpcCredentials,
  Server
} from '@/types/settings/blockchain'
import {
  getExtendedKeyFromDescriptor,
  getFingerprintFromExtendedPublicKey,
  getPublicDescriptorFromSeed
} from '@/utils/bip32'
import {
  detectElectrumSeed,
  getPrivateDescriptorFromElectrumMnemonic,
  getPrivateDescriptorFromMnemonic,
  mnemonicToSeed
} from '@/utils/bip39'
import {
  getMultisigDerivationPathFromScriptVersion,
  getMultisigScriptTypeFromScriptVersion
} from '@/utils/bitcoin'
import {
  deriveChangeDescriptor,
  descriptorHasPrivateKeyMaterial,
  getDescriptorDerivationPath,
  getFingerprint,
  keyOriginPath,
  PrivateKeyDescriptorError
} from '@/utils/descriptor'
import { devLog } from '@/utils/devConsole'
import type { PartialSyncTarget } from '@/utils/quickCheck'
import { estimateBirthHeight } from '@/utils/rpcScanStartHeight'
import { isCombinedDescriptor } from '@/utils/validation'
import {
  publicDescriptorFromPrivateKey,
  walletDescriptorsFromPrivateKey
} from '@/utils/wif'

import { toAppNetwork } from './bdkWalletMappers'
import AppElectrumClient from './electrum'
import Esplora from './esplora'
import BitcoinRpc, { adjustRpcUrl, BitcoinCoreWallet } from './rpc'

const WALLETS_DIR = `${FileSystem.documentDirectory}wallets/`

async function ensureWalletsDir() {
  const dirInfo = await FileSystem.getInfoAsync(WALLETS_DIR)
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(WALLETS_DIR, { intermediates: true })
  }
}

// expo-file-system returns file:// URIs on Android, but Rust's SQLite
// expects a plain filesystem path. Strip the scheme if present.
function uriToPath(uri: string): string {
  return uri.startsWith('file://') ? uri.slice('file://'.length) : uri
}

async function fileExists(uri: string) {
  const info = await FileSystem.getInfoAsync(uri)
  return info.exists
}

// The BDK wallet name only hashes the descriptors, and testnet and signet
// share tpub keys, so the database file name also carries the network.
// legacyInternalDescriptor is the change descriptor that was stored, so a
// change descriptor derived for the new file does not rename an old database.
async function getWalletDbUris(
  externalDescriptor: string,
  internalDescriptor: string | undefined,
  legacyInternalDescriptor: string | undefined,
  network: Network
) {
  await ensureWalletsDir()
  const legacyName = walletNameFromDescriptor(
    externalDescriptor,
    legacyInternalDescriptor,
    network
  )
  const name = walletNameFromDescriptor(
    externalDescriptor,
    internalDescriptor,
    network
  )
  return {
    legacyUri: `${WALLETS_DIR}${legacyName}.sqlite`,
    uri: `${WALLETS_DIR}${name}-${toAppNetwork(network)}.sqlite`
  }
}

type WalletData = {
  dbPath: string
  derivationPath: string
  externalDescriptor: string
  fingerprint: string
  internalDescriptor: string
  /** Multisig only, by key index: the origin path each key is written with. */
  keyDerivationPaths?: string[]
  keyFingerprints?: string[] // Optional for multisig accounts
  /** True when no database existed for these descriptors before. */
  isNewDatabase: boolean
  wallet: BdkWallet
}

/**
 * The receive and change descriptors a singlesig wallet opens with, which
 * name its database file. Undefined for keys that have no singlesig wallet.
 */
async function getWalletDescriptorsForDb(
  account: Account,
  network: Network
): Promise<[string, string] | undefined> {
  const [key] = account.keys
  if (
    account.policyType !== 'singlesig' ||
    !key ||
    typeof key.secret === 'string'
  ) {
    return
  }
  const descriptors = await getSigningDescriptors(key, network)
  return descriptors ? [descriptors.receive, descriptors.change] : undefined
}

/**
 * Private receive and change descriptors of a singlesig key, the same ones
 * its unlocked wallet opens with. Only for signing; drop them right after.
 */
async function getSigningDescriptors(
  key: Key,
  network: Network
): Promise<{ change: string; receive: string } | undefined> {
  if (typeof key.secret === 'string' || !key.scriptVersion) {
    return
  }
  const { mnemonic, passphrase, privateKey, privateKeyCompressed } = key.secret
  if (mnemonic) {
    const receive = await getDescriptorString(
      mnemonic,
      key.scriptVersion,
      KeychainKind.External,
      passphrase,
      network
    )
    const change = await getDescriptorString(
      mnemonic,
      key.scriptVersion,
      KeychainKind.Internal,
      passphrase,
      network
    )
    return { change, receive }
  }
  if (privateKey && privateKeyCompressed !== undefined) {
    return walletDescriptorsFromPrivateKey(
      privateKey,
      privateKeyCompressed,
      key.scriptVersion,
      toAppNetwork(network)
    )
  }
}

/**
 * Signs with a password-unlocked secret instead of keys held by the wallet,
 * for watch-only wallets of protected accounts. The descriptors live only
 * for this call.
 */
async function signTransactionWithSecret(
  psbt: PsbtLike,
  wallet: BdkWallet,
  key: Key,
  network: Network
): Promise<boolean> {
  const descriptors = await getSigningDescriptors(key, network)
  if (!descriptors) {
    throw new Error('This key has no private key to sign with')
  }
  const signed = wallet.signWithDescriptors(psbt, [
    normalizeWalletDescriptor(descriptors.receive),
    normalizeWalletDescriptor(descriptors.change)
  ])
  wallet.persist()
  return signed
}

async function getWalletData(
  account: Account,
  network: Network
): Promise<WalletData | undefined> {
  switch (account.policyType) {
    case 'singlesig': {
      if (account.keys.length !== 1) {
        throw new Error('Invalid key count for singlesig')
      }

      const [key] = account.keys

      if (
        key.creationType === 'generateMnemonic' ||
        key.creationType === 'importMnemonic'
      ) {
        if (
          typeof key.secret === 'string' ||
          !key.secret.mnemonic ||
          !key.scriptVersion
        ) {
          throw new Error('Invalid secret')
        }

        const walletData = await getWalletDataFromMnemonic(
          key.secret.mnemonic,
          key.scriptVersion,
          key.secret.passphrase,
          network
        )

        return walletData
      } else if (key.creationType === 'importWif') {
        if (
          typeof key.secret === 'string' ||
          !key.secret.privateKey ||
          key.secret.privateKeyCompressed === undefined ||
          !key.scriptVersion
        ) {
          throw new Error('Invalid secret')
        }

        const externalDescriptor = publicDescriptorFromPrivateKey(
          key.secret.privateKey,
          key.secret.privateKeyCompressed,
          key.scriptVersion
        )
        const signingDescriptors = walletDescriptorsFromPrivateKey(
          key.secret.privateKey,
          key.secret.privateKeyCompressed,
          key.scriptVersion,
          toAppNetwork(network)
        )
        if (!externalDescriptor || !signingDescriptors) {
          throw new Error('Invalid secret')
        }

        const { dbPath, isNewDatabase, wallet } = await getWalletFromDescriptor(
          signingDescriptors.receive,
          signingDescriptors.change,
          network
        )

        return {
          dbPath,
          derivationPath: '',
          externalDescriptor,
          fingerprint: '',
          internalDescriptor: externalDescriptor,
          isNewDatabase,
          wallet
        }
      } else if (key.creationType === 'importDescriptor') {
        if (typeof key.secret === 'string' || !key.secret.externalDescriptor) {
          throw new Error('Invalid secret')
        }

        const { externalDescriptor } = key.secret
        const { internalDescriptor } = key.secret

        const parsedDescriptor = parseDescriptor(externalDescriptor)
        const { dbPath, isNewDatabase, wallet } = await getWalletFromDescriptor(
          externalDescriptor,
          internalDescriptor,
          network
        )

        return {
          dbPath,
          derivationPath: parsedDescriptor.derivationPath,
          externalDescriptor,
          fingerprint: parsedDescriptor.fingerprint,
          internalDescriptor: internalDescriptor || '',
          isNewDatabase,
          wallet
        }
      }
      break
    }
    case 'multisig': {
      // Get script version from the first key (all keys should have the same script version)
      const scriptVersion = account.keys[0]?.scriptVersion || 'P2WSH'
      const multisigScriptType =
        getMultisigScriptTypeFromScriptVersion(scriptVersion)
      const policyDerivationPath = getMultisigDerivationPathFromScriptVersion(
        scriptVersion,
        toAppNetwork(network)
      )

      const keyData = await Promise.all(
        account.keys.map((key, keyIndex) => {
          let extendedPublicKey = ''
          let fingerprint = ''

          if (typeof key.secret === 'object') {
            fingerprint =
              (typeof key.secret === 'object' && key.secret.fingerprint) ||
              key.fingerprint ||
              ''

            if (key.secret.extendedPublicKey) {
              ;({ extendedPublicKey } = key.secret)
            } else if (key.secret.externalDescriptor) {
              try {
                const extractedKey = getExtendedKeyFromDescriptor(
                  key.secret.externalDescriptor
                )
                if (extractedKey) {
                  extendedPublicKey = extractedKey
                }
              } catch {
                // Failed to extract extended public key
              }
            }
          }

          if (!fingerprint && extendedPublicKey) {
            fingerprint = getFingerprintFromExtendedPublicKey(extendedPublicKey)
          }

          // A key imported with its own origin (or taken from another
          // account) keeps it, so signers find their key in the PSBT.
          const originPath = keyOriginPath(
            key.derivationPath,
            policyDerivationPath
          )

          return {
            extendedPublicKey,
            fingerprint,
            index: keyIndex,
            originPath
          }
        })
      )

      const validKeyData = keyData.filter(
        (
          kd
        ): kd is {
          fingerprint: string
          extendedPublicKey: string
          index: number
          originPath: string
        } =>
          kd !== null &&
          kd.fingerprint !== undefined &&
          kd.extendedPublicKey !== undefined
      )

      if (validKeyData.length !== account.keys.length) {
        throw new Error(
          `Failed to extract extended public keys from all keys (${validKeyData.length}/${account.keys.length})`
        )
      }

      const sortedKeyData = validKeyData.toSorted((a, b) =>
        a.extendedPublicKey.localeCompare(b.extendedPublicKey)
      )

      const keySection = sortedKeyData
        .map(
          ({ fingerprint, extendedPublicKey, originPath }) =>
            `[${fingerprint}/${originPath}]${extendedPublicKey}/<0;1>/*`
        )
        .join(',')

      let finalDescriptor = ''
      switch (multisigScriptType) {
        case 'P2SH': {
          finalDescriptor = `sh(sortedmulti(${account.keysRequired},${keySection}))`
          break
        }
        case 'P2SH-P2WSH': {
          finalDescriptor = `sh(wsh(sortedmulti(${account.keysRequired},${keySection})))`
          break
        }
        case 'P2WSH': {
          finalDescriptor = `wsh(sortedmulti(${account.keysRequired},${keySection}))`
          break
        }
        case 'P2TR': {
          finalDescriptor = `tr(sortedmulti(${account.keysRequired},${keySection}))`
          break
        }
        default: {
          finalDescriptor = `wsh(sortedmulti(${account.keysRequired},${keySection}))`
        }
      }

      const externalDescriptor = finalDescriptor.replaceAll('<0;1>', '0')
      const internalDescriptor = finalDescriptor.replaceAll('<0;1>', '1')

      const parsedDescriptor = parseDescriptor(externalDescriptor)

      const { dbPath, isNewDatabase, wallet } = await getWalletFromDescriptor(
        externalDescriptor,
        internalDescriptor,
        network
      )

      const keyFingerprints = validKeyData.map((kd) => kd.fingerprint)
      const keyDerivationPaths = validKeyData.map((kd) => `m/${kd.originPath}`)

      return {
        dbPath,
        derivationPath: parsedDescriptor.derivationPath,
        externalDescriptor: finalDescriptor,
        fingerprint: parsedDescriptor.fingerprint,
        internalDescriptor: '',
        isNewDatabase,
        keyDerivationPaths,
        keyFingerprints,
        wallet
      }
    }
    case 'watchonly': {
      if (account.keys.length !== 1) {
        throw new Error('Invalid key count for singlesig')
      }

      const [key] = account.keys

      if (key.creationType === 'importDescriptor') {
        if (typeof key.secret === 'string' || !key.secret.externalDescriptor) {
          throw new Error('Invalid secret')
        }

        const { externalDescriptor } = key.secret
        const { internalDescriptor } = key.secret

        const parsedDescriptor = parseDescriptor(externalDescriptor)
        const { dbPath, isNewDatabase, wallet } = await getWalletFromDescriptor(
          externalDescriptor,
          internalDescriptor,
          network
        )

        return {
          dbPath,
          derivationPath: parsedDescriptor.derivationPath,
          externalDescriptor,
          fingerprint: parsedDescriptor.fingerprint,
          internalDescriptor: internalDescriptor || '',
          isNewDatabase,
          wallet
        }
      } else if (key.creationType === 'importExtendedPub') {
        if (
          !key.scriptVersion ||
          typeof key.secret === 'string' ||
          !key.secret.fingerprint ||
          !key.secret.extendedPublicKey
        ) {
          throw new Error('Invalid account information')
        }

        const template = mapScriptVersionToBipTemplate(key.scriptVersion)

        const externalDescriptor = createPublicDescriptor(
          key.secret.extendedPublicKey,
          template,
          KeychainKind.External,
          network
        )
        const internalDescriptor = createPublicDescriptor(
          key.secret.extendedPublicKey,
          template,
          KeychainKind.Internal,
          network
        )

        const parsedDescriptor = parseDescriptor(externalDescriptor)
        const { dbPath, isNewDatabase, wallet } = await getWalletFromDescriptor(
          externalDescriptor,
          internalDescriptor,
          network
        )

        return {
          dbPath,
          derivationPath: parsedDescriptor.derivationPath,
          externalDescriptor,
          fingerprint: parsedDescriptor.fingerprint,
          internalDescriptor,
          isNewDatabase,
          wallet
        }
      } else if (key.creationType === 'importAddress') {
        // BDK does not support address descriptor
      }

      break
    }
    default: {
      break
    }
  }
}

function mapScriptVersionToBipTemplate(
  scriptVersion: NonNullable<Key['scriptVersion']>
): DescriptorTemplate {
  switch (scriptVersion) {
    case 'P2PKH': {
      return DescriptorTemplate.Bip44
    }
    case 'P2SH-P2WPKH': {
      return DescriptorTemplate.Bip49
    }
    case 'P2WPKH': {
      return DescriptorTemplate.Bip84
    }
    case 'P2TR': {
      return DescriptorTemplate.Bip86
    }
    case 'P2WSH':
    case 'P2SH-P2WSH':
    case 'P2SH': {
      throw new Error(
        `Manual descriptor creation required for ${scriptVersion}`
      )
    }
    default: {
      return DescriptorTemplate.Bip84
    }
  }
}

function getDescriptorMultiSig(
  mnemonic: NonNullable<Secret['mnemonic']>,
  scriptVersion: NonNullable<Key['scriptVersion']>,
  kind: KeychainKind,
  passphrase: Secret['passphrase'],
  network: Network
): string {
  const baseString = getPrivateDescriptorFromMnemonic(
    mnemonic,
    'P2WPKH',
    kind,
    passphrase,
    network
  )
  const keyPart = baseString.replace(/^wpkh\(/, '').replace(/\)$/, '')

  switch (scriptVersion) {
    case 'P2WSH': {
      return `wsh(${keyPart})`
    }
    case 'P2SH-P2WSH': {
      return `sh(wsh(${keyPart}))`
    }
    case 'P2SH': {
      return `sh(${keyPart})`
    }
    default: {
      throw new Error(`Unsupported script version: ${scriptVersion}`)
    }
  }
}

async function getWalletDataFromMnemonic(
  mnemonic: NonNullable<Secret['mnemonic']>,
  scriptVersion: NonNullable<Key['scriptVersion']>,
  passphrase: Secret['passphrase'],
  network: Network
) {
  const externalDescriptor = await getDescriptorString(
    mnemonic,
    scriptVersion,
    KeychainKind.External,
    passphrase,
    network
  )
  const internalDescriptor = await getDescriptorString(
    mnemonic,
    scriptVersion,
    KeychainKind.Internal,
    passphrase,
    network
  )

  const { fingerprint, derivationPath } = parseDescriptor(externalDescriptor)

  const { dbPath, isNewDatabase, wallet } = await getWalletFromDescriptor(
    externalDescriptor,
    internalDescriptor,
    network
  )

  return {
    dbPath,
    derivationPath,
    externalDescriptor,
    fingerprint,
    internalDescriptor,
    isNewDatabase,
    wallet
  }
}

function getDescriptorString(
  mnemonic: NonNullable<Secret['mnemonic']>,
  scriptVersion: NonNullable<Key['scriptVersion']>,
  kind: KeychainKind,
  passphrase: Secret['passphrase'],
  network: Network
) {
  const electrumType = detectElectrumSeed(mnemonic)
  if (electrumType) {
    return getPrivateDescriptorFromElectrumMnemonic(
      mnemonic,
      electrumType,
      kind,
      passphrase || '',
      network
    )
  }

  if (
    scriptVersion === 'P2SH' ||
    scriptVersion === 'P2SH-P2WSH' ||
    scriptVersion === 'P2WSH'
  ) {
    return getDescriptorMultiSig(
      mnemonic,
      scriptVersion,
      kind,
      passphrase,
      network
    )
  }

  return getPrivateDescriptorFromMnemonic(
    mnemonic,
    scriptVersion,
    kind,
    passphrase,
    network
  )
}

function parseDescriptor(descriptorString: string) {
  if (!descriptorString) {
    return { derivationPath: '', fingerprint: '' }
  }
  return {
    derivationPath: getDescriptorDerivationPath(descriptorString),
    fingerprint: getFingerprint(descriptorString)
  }
}

function normalizeWalletDescriptor(descriptor: string) {
  return descriptor.replace(/#\w+$/, '').replaceAll("'", 'h')
}

function resolveWalletDescriptors(
  externalDescriptor: string,
  internalDescriptor: string | undefined
) {
  const ext = normalizeWalletDescriptor(externalDescriptor)
  const givenInt = internalDescriptor
    ? normalizeWalletDescriptor(internalDescriptor)
    : undefined
  if (!isCombinedDescriptor(ext)) {
    return {
      ext,
      int: givenInt ?? deriveChangeDescriptor(ext),
      legacyInt: givenInt
    }
  }
  const receive = ext.replaceAll(/<0[,;]1>/g, '0')
  const change = ext.replaceAll(/<0[,;]1>/g, '1')
  return { ext: receive, int: change, legacyInt: change }
}

const FOREIGN_NETWORK_WALLET_MESSAGES = [
  'network mismatch',
  'network does not match',
  "network doesn't match"
]

/** True when BDK refused a database because it belongs to another network. */
function isForeignNetworkWalletError(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }
  const message = error.message.toLowerCase()
  return FOREIGN_NETWORK_WALLET_MESSAGES.some((fragment) =>
    message.includes(fragment)
  )
}

async function getWalletFromDescriptor(
  externalDescriptor: string,
  internalDescriptor: string | undefined,
  network: Network
): Promise<{ dbPath: string; isNewDatabase: boolean; wallet: BdkWallet }> {
  const { ext, int, legacyInt } = resolveWalletDescriptors(
    externalDescriptor,
    internalDescriptor
  )
  const { legacyUri, uri } = await getWalletDbUris(ext, int, legacyInt, network)
  const legacyWallet = await openLegacyWallet(
    ext,
    legacyInt,
    network,
    legacyUri,
    uri
  )
  if (legacyWallet) {
    return { ...legacyWallet, isNewDatabase: false }
  }
  const dbPath = uriToPath(uri)
  const isNewDatabase = !(await fileExists(uri))
  return {
    dbPath,
    isNewDatabase,
    wallet: new BdkWallet(ext, int, network, dbPath)
  }
}

/**
 * The database file a wallet with these descriptors opens. Its name hashes
 * the descriptors, so the private and public descriptors of one wallet name
 * different files.
 */
async function getWalletDbPath(
  externalDescriptor: string,
  internalDescriptor: string | undefined,
  network: Network
): Promise<string> {
  const { ext, int, legacyInt } = resolveWalletDescriptors(
    externalDescriptor,
    internalDescriptor
  )
  const { uri } = await getWalletDbUris(ext, int, legacyInt, network)
  return uriToPath(uri)
}

/**
 * Moves a wallet database to the file another descriptor pair opens, so a
 * wallet that switches to its public descriptors keeps its history. A file
 * already at the destination wins.
 */
async function moveWalletDb(fromPath: string, toPath: string): Promise<void> {
  if (fromPath === toPath) {
    return
  }
  const from = `file://${fromPath}`
  const to = `file://${toPath}`
  if ((await fileExists(to)) || !(await fileExists(from))) {
    return
  }
  await FileSystem.moveAsync({ from, to })
}

// Databases created before the network was part of the file name.
async function openLegacyWallet(
  ext: string,
  int: string | undefined,
  network: Network,
  legacyUri: string,
  uri: string
) {
  if ((await fileExists(uri)) || !(await fileExists(legacyUri))) {
    return
  }
  const dbPath = uriToPath(legacyUri)
  try {
    return { dbPath, wallet: new BdkWallet(ext, int, network, dbPath) }
  } catch (error) {
    if (isForeignNetworkWalletError(error)) {
      return
    }
    throw error
  }
}

async function getExtendedPublicKeyFromAccountKey(key: Key, network: Network) {
  if (
    typeof key.secret === 'string' ||
    !key.secret.mnemonic ||
    !key.scriptVersion
  ) {
    return
  }

  const externalDescriptor = await getDescriptorString(
    key.secret.mnemonic,
    key.scriptVersion,
    KeychainKind.External,
    key.secret.passphrase,
    network
  )
  return getExtendedKeyFromDescriptor(externalDescriptor)
}

function electrumHost(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return 'invalid url'
  }
}

/** Whether the wallet exposes partial script sync (`react-native-bdk-sdk` >= 0.9.0). */
function supportsPartialScriptSync(
  wallet: BdkWallet,
  backend: Exclude<Backend, 'rpc'>
): boolean {
  return backend === 'electrum'
    ? typeof wallet.raw.syncScriptsWithElectrum === 'function'
    : typeof wallet.raw.syncScriptsWithEsplora === 'function'
}

/**
 * The BDK Electrum client connects inside its constructor, which is a
 * synchronous native call: until the TCP connect returns, the JS thread is
 * blocked. The async reachability check runs first so a dead server fails
 * fast; the connect is still logged with its duration.
 */
async function connectElectrum(url: string): Promise<BdkElectrumClient> {
  await assertElectrumReachable(url)
  const host = electrumHost(url)
  const startedAt = Date.now()
  devLog('bdk', `electrum connect ${host}`)
  const client = await recordNetworkOperation(
    { event: 'bitcoinServerConnect', source: 'native', url },
    () => new BdkElectrumClient(url, { batchSize: BDK_ELECTRUM_BATCH_SIZE })
  )
  devLog('bdk', `electrum connected ${host} in ${Date.now() - startedAt} ms`)
  return client
}

/** `total` is 0 during a full scan, which has no fixed end. */
type ScanProgress = (done: number, total: number) => void

type SyncWalletOptions = {
  onProgress?: ScanProgress
  /**
   * When set, syncs only these revealed scripts, UTXO outpoints and
   * unconfirmed txids instead of every revealed address from index 0.
   */
  partialTarget?: PartialSyncTarget
  signal?: AbortSignal
}

/**
 * Inspectors fire once per script or block, so the UI gets at most one update
 * per throttle window, plus the final one. `stop` drops an update still
 * waiting once the scan is over.
 */
function throttleProgress(onProgress: ScanProgress) {
  const state: {
    lastEmitMs: number
    pending: { done: number; total: number } | null
    timer: ReturnType<typeof setTimeout> | null
  } = { lastEmitMs: 0, pending: null, timer: null }

  function stop() {
    if (state.timer) {
      clearTimeout(state.timer)
    }
    state.timer = null
    state.pending = null
  }

  function emit(done: number, total: number) {
    stop()
    state.lastEmitMs = Date.now()
    onProgress(done, total)
  }

  function flush() {
    const { pending } = state
    state.timer = null
    state.pending = null
    if (pending) {
      emit(pending.done, pending.total)
    }
  }

  function report(done: number, total: number) {
    if (total > 0 && done >= total) {
      emit(done, total)
      return
    }
    state.pending = { done, total }
    const elapsed = Date.now() - state.lastEmitMs
    if (elapsed >= BDK_PROGRESS_THROTTLE_MS) {
      flush()
      return
    }
    state.timer ??= setTimeout(flush, BDK_PROGRESS_THROTTLE_MS - elapsed)
  }

  return { report, stop }
}

async function syncWallet(
  wallet: BdkWallet,
  backend: Backend,
  url: string,
  stopGap: number,
  isFullScan: boolean,
  rpcCredentials?: RpcCredentials,
  walletBirthday?: Date,
  currentTip?: number,
  rpcScanFromHeight?: number,
  isGeneratedWallet?: boolean,
  { onProgress, partialTarget, signal }: SyncWalletOptions = {}
) {
  const progress = onProgress ? throttleProgress(onProgress) : undefined
  try {
    await recordNetworkOperation(
      { event: 'bitcoinWalletSync', source: 'native', url },
      () =>
        scanWallet(wallet, {
          backend,
          currentTip,
          isFullScan,
          isGeneratedWallet,
          onProgress: progress?.report,
          partialTarget,
          rpcCredentials,
          rpcScanFromHeight,
          signal,
          stopGap,
          url,
          walletBirthday
        })
    )
  } finally {
    progress?.stop()
  }

  // A sync that was given up on must not persist a late, partial update.
  if (signal?.aborted) {
    throw new Error(SYNC_CANCELLED_ERROR)
  }
  wallet.persist()
}

type ScanWalletParams = {
  backend: Backend
  currentTip?: number
  isFullScan: boolean
  isGeneratedWallet?: boolean
  onProgress?: ScanProgress
  partialTarget?: PartialSyncTarget
  rpcCredentials?: RpcCredentials
  rpcScanFromHeight?: number
  signal?: AbortSignal
  stopGap: number
  url: string
  walletBirthday?: Date
}

async function scanWallet(
  wallet: BdkWallet,
  {
    backend,
    currentTip,
    isFullScan,
    isGeneratedWallet,
    onProgress,
    partialTarget,
    rpcCredentials,
    rpcScanFromHeight,
    signal,
    stopGap,
    url,
    walletBirthday
  }: ScanWalletParams
) {
  if (backend === 'rpc') {
    const rpcClient = new BdkRpcClient({
      auth: rpcCredentials
        ? {
            password: rpcCredentials.password,
            type: 'userPass',
            username: rpcCredentials.username
          }
        : { type: 'none' },
      url: adjustRpcUrl(url)
    })

    // For a full scan use the wallet birthday as the start height.
    // Downloading full blocks from genesis would take hours; starting near
    // the wallet creation date keeps the scan practical.
    const checkpointHeight = wallet.latestCheckpoint()?.height ?? 0
    const scanFloor = rpcScanFromHeight ?? 0

    let startHeight: number
    if (!isFullScan) {
      startHeight = checkpointHeight
    } else if (isGeneratedWallet && walletBirthday && currentTip) {
      // For wallets we created, estimate backwards from the known chain tip.
      // This is accurate because we know exactly when the wallet was created.
      startHeight = Math.max(
        scanFloor,
        estimateBirthHeight(walletBirthday, currentTip)
      )
    } else {
      // For imported wallets the creation date is the import date, not the
      // actual wallet birthday. Use the server-configured floor (default 0).
      startHeight = scanFloor
    }

    await wallet.syncWithRpc(rpcClient, startHeight, {
      fetchMempool: true,
      inspector: onProgress && {
        inspect: ({ currentHeight, tipHeight }) =>
          onProgress(currentHeight, tipHeight)
      }
    })
    return
  }
  await scanWithServer(wallet, backend, url, stopGap, isFullScan, {
    onProgress,
    partialTarget,
    signal
  })
}

function toBdkSyncScriptsRequest(
  target: PartialSyncTarget
): SyncScriptsRequest {
  return {
    outpoints: target.outpoints,
    scripts: target.scripts.map(({ index, keychain }) => ({
      index,
      keychain:
        keychain === 'external' ? KeychainKind.External : KeychainKind.Internal
    })),
    txids: target.txids
  }
}

/**
 * Electrum and Esplora scans go through the raw FFI wallet so progress
 * inspectors and abort signals are passed directly to UniFFI. Their progress
 * inspectors need the @ubjs/core patch: without it the runtime cannot write a
 * JS object into an optional argument and the scan throws "Cannot lower this
 * object to a pointer" before it starts.
 *
 * When `partialTarget` is supplied, only those scripts, outpoints and txids
 * are queried instead of every revealed address from index 0.
 */
async function scanWithServer(
  wallet: BdkWallet,
  backend: Exclude<Backend, 'rpc'>,
  url: string,
  stopGap: number,
  isFullScan: boolean,
  { onProgress, partialTarget, signal }: SyncWalletOptions
) {
  const asyncOpts = signal ? { signal } : undefined
  const gap = BigInt(stopGap)
  const fullScanInspector = onProgress && {
    inspect: (_keychain: KeychainKind, _index: number, visited: bigint) =>
      onProgress(Number(visited), 0)
  }
  const syncInspector = onProgress && {
    inspect: (consumed: bigint, total: bigint) =>
      onProgress(Number(consumed), Number(total))
  }
  const usePartial =
    !isFullScan &&
    partialTarget !== undefined &&
    supportsPartialScriptSync(wallet, backend)

  if (backend === 'electrum') {
    const electrum = await connectElectrum(url)
    const client = electrum.raw
    if (usePartial) {
      await wallet.raw.syncScriptsWithElectrum(
        client,
        toBdkSyncScriptsRequest(partialTarget),
        syncInspector,
        asyncOpts
      )
      return
    }
    await (isFullScan
      ? wallet.raw.fullScanWithElectrum(
          client,
          gap,
          fullScanInspector,
          asyncOpts
        )
      : wallet.raw.syncWithElectrum(client, gap, syncInspector, asyncOpts))
    return
  }

  const client = new BdkEsploraClient(url, {
    parallelRequests: BDK_ESPLORA_PARALLEL_REQUESTS
  }).raw
  if (usePartial) {
    await wallet.raw.syncScriptsWithEsplora(
      client,
      toBdkSyncScriptsRequest(partialTarget),
      syncInspector,
      asyncOpts
    )
    return
  }
  await (isFullScan
    ? wallet.raw.fullScanWithEsplora(client, gap, fullScanInspector, asyncOpts)
    : wallet.raw.syncWithEsplora(client, gap, syncInspector, asyncOpts))
}

async function getTransactionInputValues(
  tx: Transaction,
  backend: Backend,
  network: BlockchainNetwork,
  url: string,
  rpcCredentials?: RpcCredentials
): Promise<Transaction['vin']> {
  if (!tx.vin.some((input) => input.value === undefined)) {
    return tx.vin
  }

  let vin: Transaction['vin'] = []

  if (backend === 'electrum') {
    const electrumClient = await AppElectrumClient.initClientFromUrl(
      url,
      network
    )
    vin = await electrumClient.getTxInputValues(tx)
    electrumClient.close()
  }

  if (backend === 'esplora') {
    const esploraClient = new Esplora(url)
    const esploraVin = await esploraClient.getTxInputValues(tx.id)
    vin = esploraVin.map((input) => ({
      previousOutput: input.previousOutput,
      scriptSig: input.scriptSig,
      sequence: input.sequence,
      value: input.value,
      witness: input.witness || []
    }))
  }

  if (backend === 'rpc') {
    const rpcClient = new BitcoinRpc(
      url,
      rpcCredentials?.username ?? '',
      rpcCredentials?.password ?? ''
    )
    vin = await Promise.all(
      tx.vin.map(async (input) => {
        if (!input.previousOutput?.txid) {
          return input
        }
        try {
          const prevTx = await rpcClient.getRawTransaction(
            input.previousOutput.txid
          )
          const prevOut = prevTx.vout[input.previousOutput.vout ?? 0]
          return {
            ...input,
            value: prevOut
              ? Math.round(prevOut.value * SATS_PER_BITCOIN)
              : undefined
          }
        } catch {
          return input
        }
      })
    )
  }

  for (const [index, vinItem] of vin.entries()) {
    vin[index] = {
      ...tx.vin[index],
      ...vinItem
    }
  }

  return vin
}

function getLastUnusedAddressFromWallet(wallet: BdkWallet): AddressInfo {
  return wallet.nextUnusedAddress(KeychainKind.External)
}

/**
 * Build a PSBT via Bitcoin Core's wallet RPC (createpsbt + walletprocesspsbt)
 * then wrap it as a BDK PsbtLike so it can be signed by wallet.sign().
 *
 * This is the correct path for RPC backends because BDK's TxBuilder.finish()
 * requires UTXOs to be in BDK's keychain index (populated only by native BDK
 * sync). Since we bypass BDK sync for RPC, the keychain index is empty and
 * TxBuilder throws OutpointNotFound. Bitcoin Core's watch-only wallet already
 * knows the UTXOs (from importdescriptors + rescanblockchain), so we delegate
 * PSBT construction to it and only use BDK for key derivation / signing.
 */
// Converts an integer satoshi amount to a BTC decimal string-safe number,
// rounding to 8 decimal places to avoid binary floating-point drift
// (e.g. avoids values like 0.1 + 0.2 style representation errors).
function satsToBtc(sats: number): number {
  return Number((sats / SATS_PER_BITCOIN).toFixed(BTC_DECIMALS))
}

// Resolves the Bitcoin Core wallet name to use for an account. Prefers the
// user-provided rpcWalletName (Settings > Server) so multiple accounts can
// share or target a specific already-existing Core wallet; otherwise falls
// back to a deterministic per-account name derived from the key fingerprint.
function resolveRpcWalletName(
  account: Account,
  rpcWalletName?: string
): string {
  const trimmed = rpcWalletName?.trim()
  if (trimmed) {
    return trimmed
  }
  const fingerprint = account.keys[0]?.fingerprint ?? account.id
  return `satsigner-${fingerprint}`
}

async function buildTransactionWithRpc(
  nodeUrl: string,
  credentials: RpcCredentials,
  walletName: string,
  data: {
    inputs: Utxo[]
    outputs: Output[]
    options: { rbf: boolean }
  }
): Promise<PsbtLike> {
  const coreWallet = new BitcoinCoreWallet(
    nodeUrl,
    credentials.username,
    credentials.password,
    walletName
  )

  const rpcInputs = data.inputs.map((u) => ({
    sequence: data.options.rbf ? SEQUENCE_RBF : SEQUENCE_FINAL,
    txid: u.txid,
    vout: u.vout
  }))

  // Bitcoin Core's `createpsbt` takes an array of single-key {address: amount}
  // objects for its `outputs` param — each array element is a distinct output,
  // which is how the RPC lets multiple outputs share the same address. Merging
  // them into a single Record<address, number> would silently collapse
  // legitimate duplicate-address outputs into one. Sats are integers, so each
  // amount is converted to BTC exactly once (no repeated float accumulation).
  const rpcOutputs = data.outputs.map((o) => ({
    [o.to]: satsToBtc(o.amount)
  }))

  // Step 1: create unsigned PSBT
  const rawPsbt = await coreWallet.createPsbt(rpcInputs, rpcOutputs)

  // Step 2: walletprocesspsbt with sign=false to add witness_utxo and bip32_derivation
  // The watch-only Core wallet enriches the PSBT without trying to sign it.
  const processed = await coreWallet.walletProcessPsbt(rawPsbt)

  return new Psbt(processed.psbt)
}

function buildTransaction(
  wallet: BdkWallet,
  data: {
    inputs: Utxo[]
    outputs: Output[]
    fee: number
    options: {
      rbf: boolean
    }
  }
): Promise<PsbtLike> {
  const txBuilder = new BdkTxBuilder()

  txBuilder.addUtxos(
    data.inputs.map((utxo) => ({ txid: utxo.txid, vout: utxo.vout }))
  )
  txBuilder.manuallySelectedOnly()

  for (const output of data.outputs) {
    txBuilder.addRecipient(output.to, output.amount)
  }

  txBuilder.feeAbsolute(data.fee)
  // bdk_wallet signals RBF when no sequence is set. Without RBF the sequence
  // stays below final so its anti-fee-sniping nLockTime is still enforced.
  txBuilder.setExactSequence(
    data.options.rbf ? SEQUENCE_RBF : SEQUENCE_LOCKTIME_NO_RBF
  )

  return txBuilder.finish(wallet)
}

function isUtxoInWallet(
  wallet: BdkWallet,
  utxo: Pick<Utxo, 'txid' | 'vout'>
): boolean {
  return wallet.getUtxo({ txid: utxo.txid, vout: utxo.vout }) !== undefined
}

async function buildReplacementPsbt(
  wallet: BdkWallet,
  data: {
    changeAddress?: string
    feeRate: number
    originalTxid: string
    recipients: FeeReplacementRecipient[]
    sweepTo?: string
    unspendable: Pick<Utxo, 'txid' | 'vout'>[]
  }
): Promise<PsbtLike> {
  const params = new BdkPsbtParams()
  params.feeRate(data.feeRate)
  params.addRecipients(data.recipients)
  params.unspendable(data.unspendable.map(({ txid, vout }) => ({ txid, vout })))
  if (data.sweepTo) {
    // bdk_wallet only accepts a replacement without recipients as a sweep to
    // an explicit address. Without manuallySelectedOnly the sweep would also
    // spend every other wallet UTXO.
    params.manuallySelectedOnly()
    params.coinSelection(new SelectionStrategy.All())
  }
  const drainTo = data.sweepTo ?? data.changeAddress
  if (drainTo) {
    params.changeAddress(drainTo)
  }
  const { psbt } = await wallet.replaceByFee(params, [data.originalTxid])
  return psbt
}

/** The Bitcoin Core wallet that builds the account's sends, if any. */
function coreWalletBuilder(server: Server, account: Account | undefined) {
  const { backend, url, rpcCredentials, rpcWalletName } = server
  if (backend !== 'rpc' || !url || !rpcCredentials || !account) {
    return undefined
  }
  return {
    rpcCredentials,
    url,
    walletName: resolveRpcWalletName(account, rpcWalletName)
  }
}

/**
 * Whether the BDK wallet that builds this send lacks one of its inputs. The
 * change of a send broadcast moments ago is already in the account, but the
 * wallet only learns its transaction with the next sync.
 */
function hasInputsMissingFromWallet(
  wallet: BdkWallet,
  server: Server,
  account: Account | undefined,
  inputs: Utxo[]
): boolean {
  if (coreWalletBuilder(server, account)) {
    return false
  }
  return inputs.some((utxo) => !isUtxoInWallet(wallet, utxo))
}

function buildPsbtWithRpcOrBdkWallet(
  wallet: BdkWallet,
  server: Server,
  account: Account | undefined,
  data: {
    fee: number
    inputs: Utxo[]
    outputs: Output[]
    options: { rbf: boolean }
  }
): Promise<PsbtLike> {
  const core = coreWalletBuilder(server, account)
  if (core) {
    return buildTransactionWithRpc(
      core.url,
      core.rpcCredentials,
      core.walletName,
      {
        inputs: data.inputs,
        options: data.options,
        outputs: data.outputs
      }
    )
  }

  return buildTransaction(wallet, data)
}

function signTransaction(psbt: PsbtLike, wallet: BdkWallet): boolean {
  const signed = wallet.sign(psbt)
  wallet.persist()
  return signed
}

function broadcastWithBackend(
  wallet: BdkWallet,
  psbt: PsbtLike,
  backend: Backend,
  url: string,
  rpcCredentials?: RpcCredentials
): Promise<string> {
  if (backend === 'electrum') {
    return assertElectrumReachable(url).then(() =>
      wallet.broadcastWithElectrum(url, psbt)
    )
  }
  if (backend === 'rpc') {
    const rpcClient = new BdkRpcClient({
      auth: rpcCredentials
        ? {
            password: rpcCredentials.password,
            type: 'userPass',
            username: rpcCredentials.username
          }
        : { type: 'none' },
      url: adjustRpcUrl(url)
    })
    return wallet.broadcastWithRpc(rpcClient, psbt)
  }
  return wallet.broadcastWithEsplora(url, psbt)
}

function broadcastTransaction(
  wallet: BdkWallet,
  psbt: PsbtLike,
  backend: Backend,
  url: string,
  rpcCredentials?: RpcCredentials
): Promise<string> {
  return recordNetworkOperation(
    { event: 'bitcoinTransactionBroadcast', source: 'native', url },
    () => broadcastWithBackend(wallet, psbt, backend, url, rpcCredentials)
  )
}

// ─── Bitcoin Core wallet sync (importdescriptors path) ───────────────────────

/**
 * Derive a pair of watch-only (public) descriptors for an account.
 * Used to import the wallet into Bitcoin Core's descriptor wallet.
 * Returns [externalDescriptor, internalDescriptor].
 */
function getPublicDescriptorsForAccount(
  account: Pick<Account, 'keys'>,
  network: Network
): [string, string] | null {
  const [key] = account.keys
  if (!key) {
    return null
  }

  try {
    if (
      key.creationType === 'generateMnemonic' ||
      key.creationType === 'importMnemonic'
    ) {
      if (
        typeof key.secret === 'string' ||
        !key.secret.mnemonic ||
        !key.scriptVersion
      ) {
        return null
      }
      const seed = mnemonicToSeed(
        key.secret.mnemonic,
        key.secret.passphrase ?? ''
      )
      const external = getPublicDescriptorFromSeed(
        seed,
        key.scriptVersion,
        KeychainKind.External,
        network
      )
      const internal = getPublicDescriptorFromSeed(
        seed,
        key.scriptVersion,
        KeychainKind.Internal,
        network
      )
      return [external, internal]
    }

    if (key.creationType === 'importWif') {
      if (
        typeof key.secret === 'string' ||
        !key.secret.privateKey ||
        key.secret.privateKeyCompressed === undefined ||
        !key.scriptVersion
      ) {
        return null
      }
      const descriptor = publicDescriptorFromPrivateKey(
        key.secret.privateKey,
        key.secret.privateKeyCompressed,
        key.scriptVersion
      )
      if (!descriptor) {
        return null
      }
      return [descriptor, descriptor]
    }

    if (key.creationType === 'importExtendedPub') {
      if (
        typeof key.secret === 'string' ||
        !key.secret.extendedPublicKey ||
        !key.scriptVersion
      ) {
        return null
      }
      const template = mapScriptVersionToBipTemplate(key.scriptVersion)
      const external = createPublicDescriptor(
        key.secret.extendedPublicKey,
        template,
        KeychainKind.External,
        network
      )
      const internal = createPublicDescriptor(
        key.secret.extendedPublicKey,
        template,
        KeychainKind.Internal,
        network
      )
      return [external, internal]
    }

    if (key.creationType === 'importDescriptor') {
      if (typeof key.secret === 'string' || !key.secret.externalDescriptor) {
        return null
      }
      const ext = key.secret.externalDescriptor
      const int = key.secret.internalDescriptor
      if (!int) {
        return null
      }
      // Imported descriptors may contain private key material (xprv/tprv/etc).
      // We must never forward that to a remote Bitcoin Core node just to
      // derive a watch-only import — refuse instead of silently leaking it.
      if (
        descriptorHasPrivateKeyMaterial(ext) ||
        descriptorHasPrivateKeyMaterial(int)
      ) {
        throw new PrivateKeyDescriptorError(
          'This account was imported from a descriptor containing private ' +
            'key material. Core wallet sync cannot safely convert it to a ' +
            'watch-only descriptor — re-import using the extended public ' +
            'key (xpub/ypub/zpub) instead.'
        )
      }
      return [ext, int]
    }
  } catch (error) {
    if (error instanceof PrivateKeyDescriptorError) {
      throw error
    }
    // fall through to null
  }

  return null
}

async function deleteWalletDb(dbPath: string): Promise<void> {
  try {
    const uri = dbPath.startsWith('/') ? `file://${dbPath}` : dbPath
    const info = await FileSystem.getInfoAsync(uri)
    if (info.exists) {
      await FileSystem.deleteAsync(uri, { idempotent: true })
    }
  } catch {
    // best-effort; if the file is already gone the wallet will be recreated
  }
}

export {
  broadcastTransaction,
  buildPsbtWithRpcOrBdkWallet,
  buildReplacementPsbt,
  buildTransactionWithRpc,
  deleteWalletDb,
  getDescriptorString,
  getExtendedPublicKeyFromAccountKey,
  getLastUnusedAddressFromWallet,
  getPublicDescriptorsForAccount,
  getTransactionInputValues,
  getWalletDbPath,
  getWalletDescriptorsForDb,
  getWalletData,
  getWalletFromDescriptor,
  hasInputsMissingFromWallet,
  isUtxoInWallet,
  moveWalletDb,
  parseDescriptor,
  resolveRpcWalletName,
  signTransaction,
  signTransactionWithSecret,
  supportsPartialScriptSync,
  syncWallet
}
