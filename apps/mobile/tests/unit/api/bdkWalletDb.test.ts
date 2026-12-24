import * as FileSystem from 'expo-file-system/legacy'
import {
  BdkWallet,
  Network,
  Psbt,
  walletNameFromDescriptor
} from 'react-native-bdk-sdk'

import {
  deleteAllWalletDbs,
  getWalletData,
  getWalletDbPath,
  getWalletFromDescriptor,
  moveWalletDb,
  signTransactionWithSecret
} from '@/api/bdk'
import type { Account, Key } from '@/types/models/Account'

jest.mock<typeof import('expo-file-system/legacy')>(
  'expo-file-system/legacy',
  () => ({
    ...jest.requireActual<typeof import('expo-file-system/legacy')>(
      'expo-file-system/legacy'
    ),
    deleteAsync: jest.fn(),
    documentDirectory: 'file:///doc/',
    getInfoAsync: jest.fn(),
    makeDirectoryAsync: jest.fn(),
    moveAsync: jest.fn()
  })
)

jest.mock<typeof import('react-native-bdk-sdk')>('react-native-bdk-sdk', () => {
  const actual = jest.requireActual<typeof import('react-native-bdk-sdk')>(
    'react-native-bdk-sdk'
  )
  return {
    ...actual,
    BdkWallet: Object.assign(jest.fn(), {
      fromMultipath: actual.BdkWallet.fromMultipath,
      fromRaw: actual.BdkWallet.fromRaw,
      prototype: actual.BdkWallet.prototype
    })
  }
})

const mockGetInfo = jest.mocked(FileSystem.getInfoAsync)
const MockBdkWallet = jest.mocked(BdkWallet)

const DESCRIPTOR = 'wpkh([00000000/84h/1h/0h]tpubD6NzVbkrYhZ4X/0/*)'
const CHANGE_DESCRIPTOR = 'wpkh([00000000/84h/1h/0h]tpubD6NzVbkrYhZ4X/1/*)'
const WALLETS_PATH = '/doc/wallets/'
const RECEIVE_ONLY_NAME = 'named-receive-only'
const WITH_CHANGE_NAME = 'named-with-change'
const LEGACY_PATH = `${WALLETS_PATH}${RECEIVE_ONLY_NAME}.sqlite`
const SIGNET_PATH = `${WALLETS_PATH}${WITH_CHANGE_NAME}-signet.sqlite`
const TESTNET_PATH = `${WALLETS_PATH}${WITH_CHANGE_NAME}-testnet.sqlite`

function fileInfo(uri: string, exists: boolean): FileSystem.FileInfo {
  if (!exists) {
    return { exists: false, isDirectory: false, uri }
  }
  return {
    exists: true,
    isDirectory: false,
    modificationTime: 0,
    size: 0,
    uri
  }
}

function mockExistingFiles(paths: string[]) {
  mockGetInfo.mockImplementation((uri) =>
    Promise.resolve(
      fileInfo(
        uri,
        paths.some((path) => uri === `file://${path}`)
      )
    )
  )
}

describe('getWalletFromDescriptor', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest
      .mocked(walletNameFromDescriptor)
      .mockImplementation((_ext, change) =>
        change ? WITH_CHANGE_NAME : RECEIVE_ONLY_NAME
      )
  })

  it('creates the database in a file named after the network', async () => {
    mockExistingFiles([WALLETS_PATH])

    const { dbPath, isNewDatabase } = await getWalletFromDescriptor(
      DESCRIPTOR,
      undefined,
      Network.Testnet
    )

    expect(dbPath).toBe(TESTNET_PATH)
    expect(isNewDatabase).toBe(true)
  })

  it('reports a database that already existed as not new', async () => {
    mockExistingFiles([WALLETS_PATH, TESTNET_PATH])

    const { isNewDatabase } = await getWalletFromDescriptor(
      DESCRIPTOR,
      undefined,
      Network.Testnet
    )

    expect(isNewDatabase).toBe(false)
  })

  it('keeps using a legacy database created for the same network', async () => {
    mockExistingFiles([WALLETS_PATH, LEGACY_PATH])

    const { dbPath, isNewDatabase } = await getWalletFromDescriptor(
      DESCRIPTOR,
      undefined,
      Network.Signet
    )

    expect(dbPath).toBe(LEGACY_PATH)
    expect(isNewDatabase).toBe(false)
    expect(walletNameFromDescriptor).toHaveBeenCalledWith(
      DESCRIPTOR,
      undefined,
      Network.Signet
    )
    expect(MockBdkWallet).toHaveBeenCalledWith(
      DESCRIPTOR,
      undefined,
      Network.Signet,
      LEGACY_PATH
    )
  })

  it('rethrows a legacy database error that is not a network mismatch', async () => {
    mockExistingFiles([WALLETS_PATH, LEGACY_PATH])
    MockBdkWallet.mockImplementationOnce(() => {
      throw new Error('database is locked')
    })

    await expect(
      getWalletFromDescriptor(DESCRIPTOR, undefined, Network.Signet)
    ).rejects.toThrow('database is locked')
    expect(MockBdkWallet).toHaveBeenCalledTimes(1)
  })

  it('creates a new database when the legacy one is for another network', async () => {
    mockExistingFiles([WALLETS_PATH, LEGACY_PATH])
    MockBdkWallet.mockImplementationOnce(() => {
      throw new Error('Loaded wallet network mismatch')
    })

    const { dbPath } = await getWalletFromDescriptor(
      DESCRIPTOR,
      undefined,
      Network.Testnet
    )

    expect(dbPath).toBe(TESTNET_PATH)
    expect(MockBdkWallet).toHaveBeenLastCalledWith(
      DESCRIPTOR,
      CHANGE_DESCRIPTOR,
      Network.Testnet,
      TESTNET_PATH
    )
  })

  it('prefers the network database over the legacy one', async () => {
    mockExistingFiles([WALLETS_PATH, LEGACY_PATH, SIGNET_PATH])

    const { dbPath } = await getWalletFromDescriptor(
      DESCRIPTOR,
      undefined,
      Network.Signet
    )

    expect(dbPath).toBe(SIGNET_PATH)
    expect(MockBdkWallet).toHaveBeenCalledTimes(1)
  })

  it('derives the change descriptor when only the receive one is given', async () => {
    mockExistingFiles([WALLETS_PATH])

    await getWalletFromDescriptor(`${DESCRIPTOR}#abcdefgh`, '', Network.Signet)

    expect(MockBdkWallet).toHaveBeenCalledWith(
      DESCRIPTOR,
      CHANGE_DESCRIPTOR,
      Network.Signet,
      SIGNET_PATH
    )
  })

  it('keeps the given change descriptor', async () => {
    mockExistingFiles([WALLETS_PATH])
    const changeDescriptor = 'wpkh([00000000/84h/1h/0h]tpubD6NzVbkrYhZ4X/5/*)'

    await getWalletFromDescriptor(DESCRIPTOR, changeDescriptor, Network.Signet)

    expect(MockBdkWallet).toHaveBeenCalledWith(
      DESCRIPTOR,
      changeDescriptor,
      Network.Signet,
      SIGNET_PATH
    )
  })
})

describe('password-protected singlesig wallets', () => {
  const lockedKey: Key = {
    creationType: 'importMnemonic',
    fingerprint: '00000000',
    index: 0,
    iv: '',
    scriptVersion: 'P2WPKH',
    secret: {
      locked: {
        cipher: 'c',
        iv: 'i',
        kdf: 'pbkdf2:i=1',
        salt: 's',
        tag: 't',
        v: 1
      }
    }
  }
  const lockedAccount: Account = {
    addresses: [],
    createdAt: new Date('2024-01-01'),
    displayIndex: 0,
    id: 'acc-1',
    keyCount: 1,
    keys: [lockedKey],
    keysRequired: 1,
    labels: {},
    name: 'Locked',
    network: 'signet',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date(),
      relays: [],
      syncStart: new Date(),
      trustedMemberDevices: []
    },
    passwordProtected: true,
    policyType: 'singlesig',
    summary: {
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [],
    utxos: []
  }

  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(walletNameFromDescriptor).mockReturnValue(WITH_CHANGE_NAME)
  })

  it('refuses to open a wallet while the key is still locked', async () => {
    mockExistingFiles([WALLETS_PATH, SIGNET_PATH])

    await expect(getWalletData(lockedAccount, Network.Signet)).rejects.toThrow(
      'Invalid secret'
    )
    expect(MockBdkWallet).not.toHaveBeenCalled()
  })

  it('names the database after the descriptors it opens with', async () => {
    mockExistingFiles([WALLETS_PATH])

    await expect(
      getWalletDbPath(DESCRIPTOR, CHANGE_DESCRIPTOR, Network.Signet)
    ).resolves.toBe(SIGNET_PATH)
  })

  it('refuses to sign with a key that has no private material', async () => {
    const wallet = new BdkWallet('', undefined, Network.Signet, '')
    const psbt = new Psbt('cHNidP8BAA==')

    await expect(
      signTransactionWithSecret(
        psbt,
        wallet,
        { ...lockedKey, secret: { extendedPublicKey: 'tpub' } },
        Network.Signet
      )
    ).rejects.toThrow('no private key')
  })
})

describe('moveWalletDb', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('moves the history to the new database file', async () => {
    mockExistingFiles(['/doc/wallets/old.sqlite'])

    await moveWalletDb('/doc/wallets/old.sqlite', '/doc/wallets/new.sqlite')

    expect(FileSystem.moveAsync).toHaveBeenCalledWith({
      from: 'file:///doc/wallets/old.sqlite',
      to: 'file:///doc/wallets/new.sqlite'
    })
  })

  it('never overwrites a database already at the new name', async () => {
    mockExistingFiles(['/doc/wallets/old.sqlite', '/doc/wallets/new.sqlite'])

    await moveWalletDb('/doc/wallets/old.sqlite', '/doc/wallets/new.sqlite')

    expect(FileSystem.moveAsync).not.toHaveBeenCalled()
  })

  it('does nothing when both names are the same file', async () => {
    await moveWalletDb('/doc/wallets/a.sqlite', '/doc/wallets/a.sqlite')

    expect(FileSystem.getInfoAsync).not.toHaveBeenCalled()
  })
})

describe('deleteAllWalletDbs', () => {
  it('deletes the folder with the database of every wallet', async () => {
    await deleteAllWalletDbs()

    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(
      'file:///doc/wallets/',
      { idempotent: true }
    )
  })
})
