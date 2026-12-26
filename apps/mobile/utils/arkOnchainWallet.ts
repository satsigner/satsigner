import { hex } from '@scure/base'
import { payments } from 'bitcoinjs-lib'

import { COMPRESSED_PUBKEY_PREFIX_BYTES } from '@/constants/btc'
import type { Account } from '@/types/models/Account'
import type { Network } from '@/types/settings/blockchain'
import { isImportedAddressAccount } from '@/utils/account'
import { isLockedAccountStub } from '@/utils/accountVaultData'
import { getAddressKeyPairFromExtendedKey } from '@/utils/bip32'
import {
  getExtendedPublicKeyFromMnemonic,
  getFingerprintFromMnemonic
} from '@/utils/bip39'
import { appNetworkToBdkNetwork, bitcoinjsNetwork } from '@/utils/bitcoin'
import { normalizeMnemonic } from '@/utils/seed'

const ARK_SEED_PASSPHRASE = ''
const FIRST_RECEIVE_PATH = '0/0'

type ArkOnchainWalletIdentity = {
  fingerprint: string
  firstAddress: string
  network: Network
}

/** Why the coins of the Ark on-chain wallet may not be Ark's alone. */
type ArkOnchainWalletConflict = {
  accountName: string
  reason: 'locked' | 'sharedSeed'
}

/**
 * Public facts that tell which wallet bark's on-chain wallet is. Bark opens it
 * on account 0 of the standard Taproot path, with no passphrase.
 */
function getArkOnchainWalletIdentity(
  mnemonic: string,
  network: Network
): ArkOnchainWalletIdentity {
  const seedWords = normalizeMnemonic(mnemonic)
  const bdkNetwork = appNetworkToBdkNetwork(network)
  const extendedPublicKey = getExtendedPublicKeyFromMnemonic(
    seedWords,
    ARK_SEED_PASSPHRASE,
    bdkNetwork,
    'P2TR'
  )
  const { publicKey } = getAddressKeyPairFromExtendedKey(
    extendedPublicKey,
    bdkNetwork,
    FIRST_RECEIVE_PATH
  )
  const { address } = payments.p2tr({
    internalPubkey: hex
      .decode(publicKey)
      .subarray(COMPRESSED_PUBKEY_PREFIX_BYTES),
    network: bitcoinjsNetwork(network)
  })
  if (!address) {
    throw new Error('Could not derive the first Ark on-chain address')
  }
  return {
    fingerprint: getFingerprintFromMnemonic(seedWords, ARK_SEED_PASSPHRASE),
    firstAddress: address,
    network
  }
}

function sharesArkOnchainWallet(
  account: Account,
  { fingerprint, firstAddress, network }: ArkOnchainWalletIdentity
): boolean {
  if (account.network !== network || isImportedAddressAccount(account)) {
    return false
  }
  if (account.addresses.length > 0) {
    return account.addresses.some(({ address }) => address === firstAddress)
  }
  // An account that never synced has no addresses to compare yet.
  const [firstKey] = account.keys
  return (
    account.policyType !== 'multisig' &&
    firstKey?.scriptVersion === 'P2TR' &&
    firstKey.fingerprint === fingerprint
  )
}

/**
 * The Taproot account that holds the same coins as the Ark on-chain wallet, or
 * else a locked account, whose keys stay unknown until it is unlocked.
 */
function findArkOnchainWalletConflict(
  accounts: Account[],
  identity: ArkOnchainWalletIdentity
): ArkOnchainWalletConflict | undefined {
  const sharedAccount = accounts.find((account) =>
    sharesArkOnchainWallet(account, identity)
  )
  if (sharedAccount) {
    return { accountName: sharedAccount.name, reason: 'sharedSeed' }
  }
  const lockedAccount = accounts.find(
    (account) =>
      account.network === identity.network && isLockedAccountStub(account)
  )
  if (lockedAccount) {
    return { accountName: lockedAccount.name, reason: 'locked' }
  }
  return undefined
}

export {
  type ArkOnchainWalletConflict,
  type ArkOnchainWalletIdentity,
  findArkOnchainWalletConflict,
  getArkOnchainWalletIdentity
}
