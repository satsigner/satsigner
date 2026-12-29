import type { Account, Key } from '@/types/models/Account'
import type { Address } from '@/types/models/Address'
import { createLockedAccountStub } from '@/utils/accountVaultData'
import {
  findArkOnchainWalletConflict,
  getArkOnchainWalletIdentity
} from '@/utils/arkOnchainWallet'
import { getFingerprintFromMnemonic } from '@/utils/bip39'

// BIP86 test vector: the first receive address of account 0 on mainnet.
const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const BIP86_FIRST_ADDRESS =
  'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr'
const OTHER_ADDRESS =
  'bc1p4qhjn9zdvkux4e44uhx8tc55attvtyu358kutcqkudyccelu0was9fqzwh'
const PASSPHRASE = 'satoshi'

const IDENTITY = getArkOnchainWalletIdentity(MNEMONIC, 'bitcoin')

function buildAddress(address: string): Address {
  return {
    address,
    label: '',
    summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 },
    transactions: [],
    utxos: []
  }
}

function buildAccount({
  addresses = [],
  key = {},
  ...overrides
}: Partial<Omit<Account, 'addresses'>> & {
  addresses?: string[]
  key?: Partial<Key>
} = {}): Account {
  return {
    addresses: addresses.map(buildAddress),
    createdAt: new Date(0),
    displayIndex: 0,
    id: 'taproot-1',
    keyCount: 1,
    keys: [
      {
        creationType: 'importMnemonic',
        fingerprint: IDENTITY.fingerprint,
        index: 0,
        iv: '',
        scriptVersion: 'P2TR',
        secret: '',
        ...key
      }
    ],
    keysRequired: 1,
    labels: {},
    name: 'Taproot',
    network: 'bitcoin',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date(0),
      relays: [],
      syncStart: new Date(0),
      trustedMemberDevices: []
    },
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
    utxos: [],
    ...overrides
  }
}

const LOCKED_ACCOUNT = createLockedAccountStub({
  createdAt: new Date(0),
  displayIndex: 1,
  id: 'locked-1',
  name: 'Locked',
  network: 'bitcoin'
})

function findConflict(...accounts: Account[]) {
  return findArkOnchainWalletConflict(accounts, IDENTITY)
}

const SHARED_SEED_CONFLICT = { accountName: 'Taproot', reason: 'sharedSeed' }

describe('getArkOnchainWalletIdentity', () => {
  it('derives the BIP86 address of account 0', () => {
    expect(IDENTITY.firstAddress).toBe(BIP86_FIRST_ADDRESS)
  })

  it('reads a seed typed with other spacing and case', () => {
    const typed = `  ${MNEMONIC.toUpperCase().replaceAll(' ', '  ')} `

    expect(getArkOnchainWalletIdentity(typed, 'bitcoin')).toStrictEqual(
      IDENTITY
    )
  })

  it('uses the test network path and prefix on signet', () => {
    const { firstAddress } = getArkOnchainWalletIdentity(MNEMONIC, 'signet')

    expect(firstAddress).toMatch(/^tb1p/)
  })
})

describe('findArkOnchainWalletConflict', () => {
  it('finds a synced account that has the same address', () => {
    expect(
      findConflict(
        buildAccount({ addresses: [OTHER_ADDRESS, BIP86_FIRST_ADDRESS] })
      )
    ).toStrictEqual(SHARED_SEED_CONFLICT)
  })

  it('finds a watch-only account whose fingerprint is unknown', () => {
    expect(
      findConflict(
        buildAccount({
          addresses: [BIP86_FIRST_ADDRESS],
          key: { creationType: 'importExtendedPub', fingerprint: '00000000' },
          policyType: 'watchonly'
        })
      )
    ).toStrictEqual(SHARED_SEED_CONFLICT)
  })

  it('finds an account that never synced by its fingerprint', () => {
    expect(findConflict(buildAccount())).toStrictEqual(SHARED_SEED_CONFLICT)
  })

  it('skips an account of the same seed on another derivation path', () => {
    expect(
      findConflict(buildAccount({ addresses: [OTHER_ADDRESS] }))
    ).toBeUndefined()
  })

  it('skips an account of the same seed with a passphrase', () => {
    expect(
      findConflict(
        buildAccount({
          key: { fingerprint: getFingerprintFromMnemonic(MNEMONIC, PASSPHRASE) }
        })
      )
    ).toBeUndefined()
  })

  it('skips a native segwit account of the same seed', () => {
    expect(
      findConflict(buildAccount({ key: { scriptVersion: 'P2WPKH' } }))
    ).toBeUndefined()
  })

  it('skips a multisig account that uses the seed as one of its keys', () => {
    expect(
      findConflict(buildAccount({ policyType: 'multisig' }))
    ).toBeUndefined()
  })

  it('skips an account on another network', () => {
    expect(
      findConflict(
        buildAccount({ addresses: [BIP86_FIRST_ADDRESS], network: 'signet' })
      )
    ).toBeUndefined()
  })

  it('cannot clear an account whose keys are locked', () => {
    expect(findConflict(LOCKED_ACCOUNT)).toStrictEqual({
      accountName: 'Locked',
      reason: 'locked'
    })
  })

  it('names the account known to share the seed before a locked one', () => {
    expect(findConflict(LOCKED_ACCOUNT, buildAccount())).toStrictEqual(
      SHARED_SEED_CONFLICT
    )
  })

  it('skips a locked account on another network', () => {
    expect(
      findConflict({ ...LOCKED_ACCOUNT, network: 'signet' })
    ).toBeUndefined()
  })

  it('checks the keys of a password-protected account once unlocked', () => {
    expect(
      findConflict(
        buildAccount({ addresses: [OTHER_ADDRESS], passwordProtected: true })
      )
    ).toBeUndefined()
    expect(
      findConflict(buildAccount({ passwordProtected: true }))
    ).toStrictEqual(SHARED_SEED_CONFLICT)
  })

  it('skips a single watched address', () => {
    expect(
      findConflict(
        buildAccount({
          addresses: [BIP86_FIRST_ADDRESS],
          key: { creationType: 'importAddress' }
        })
      )
    ).toBeUndefined()
  })
})
