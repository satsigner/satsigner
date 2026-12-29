import { getKeySecret, storeKeySecret } from '@/storage/encrypted'
import { useAccountsStore } from '@/store/accounts'
import { useAccountVaultSessionStore } from '@/store/accountVaultSession'
import { useWalletsStore } from '@/store/wallets'
import type { Account } from '@/types/models/Account'
import type { WatchedAddress } from '@/types/models/Address'
import { storeAccountSecrets } from '@/utils/accountPassword'
import { decryptAccountKeySecrets } from '@/utils/decryption'
import { saveWatchedAddresses } from '@/utils/watchedAddresses'

jest.mock<typeof import('@/utils/accountPassword')>(
  '@/utils/accountPassword',
  () => ({
    ...jest.requireActual<typeof import('@/utils/accountPassword')>(
      '@/utils/accountPassword'
    ),
    storeAccountSecrets: jest.fn()
  })
)

jest.mock<typeof import('@/utils/decryption')>('@/utils/decryption', () => ({
  ...jest.requireActual<typeof import('@/utils/decryption')>(
    '@/utils/decryption'
  ),
  decryptAccountKeySecrets: jest.fn()
}))

const ACCOUNT_ID = 'watch-1'
const PASSWORD_KEY = { kdf: 'kdf', key: 'key', salt: 'salt' }

const initialAccountsState = useAccountsStore.getState()

function watched(address: string): WatchedAddress {
  return {
    address,
    label: '',
    summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 },
    transactions: [],
    utxos: []
  }
}

function watchOnlyAccount(addresses: string[]): Account {
  return {
    addresses: addresses.map(watched),
    createdAt: new Date(0),
    displayIndex: 0,
    id: ACCOUNT_ID,
    keyCount: addresses.length,
    keys: addresses.map((_, index) => ({
      creationType: 'importAddress',
      index,
      iv: '',
      scriptVersion: 'P2WPKH',
      secret: ''
    })),
    keysRequired: 1,
    labels: {},
    name: 'Watched',
    network: 'signet',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      deviceNpub: '',
      deviceNsec: '',
      dms: [],
      lastUpdated: new Date(0),
      relays: [],
      syncStart: new Date(0),
      trustedMemberDevices: []
    },
    policyType: 'watchonly',
    summary: {
      balance: 5000,
      numberOfAddresses: addresses.length,
      numberOfTransactions: 1,
      numberOfUtxos: 1,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [],
    utxos: []
  }
}

describe('saveWatchedAddresses', () => {
  const updateAccount = jest.fn()

  beforeEach(() => {
    jest.mocked(storeAccountSecrets).mockResolvedValue()
    jest
      .mocked(decryptAccountKeySecrets)
      .mockResolvedValue([
        { externalDescriptor: 'addr(a)' },
        { externalDescriptor: 'addr(b)' }
      ])
    useAccountsStore.setState({ ...initialAccountsState, updateAccount })
    useWalletsStore.setState({ addresses: { [ACCOUNT_ID]: 'a' } })
    useAccountVaultSessionStore.getState().clearAllUnlockedVaults()
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('stores one secret for each address in the saved order', async () => {
    const account = watchOnlyAccount(['a', 'b'])

    await saveWatchedAddresses(account, ['c', 'a', 'b'].map(watched))

    expect(storeAccountSecrets).toHaveBeenCalledWith(
      account,
      [
        { externalDescriptor: 'addr(c)' },
        { externalDescriptor: 'addr(a)' },
        { externalDescriptor: 'addr(b)' }
      ],
      undefined
    )
    expect(updateAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        keyCount: 3,
        keys: [0, 1, 2].map((index) =>
          expect.objectContaining({ creationType: 'importAddress', index })
        ),
        syncStatus: 'unsynced'
      })
    )
    expect(useWalletsStore.getState().addresses[ACCOUNT_ID]).toBe('c')
  })

  it('frees the slots of removed addresses', async () => {
    for (const slot of [0, 1, 2]) {
      await storeKeySecret(ACCOUNT_ID, slot, 'secret', 'iv')
    }

    await saveWatchedAddresses(
      watchOnlyAccount(['a', 'b', 'c']),
      ['a', 'c'].map(watched)
    )

    await expect(getKeySecret(ACCOUNT_ID, 1)).resolves.not.toBeNull()
    await expect(getKeySecret(ACCOUNT_ID, 2)).resolves.toBeNull()
  })

  it('seals the secrets of an unlocked account under its password', async () => {
    useAccountVaultSessionStore.getState().setUnlockedVault(ACCOUNT_ID, {
      passwordKey: PASSWORD_KEY,
      secrets: [{ externalDescriptor: 'addr(a)' }]
    })
    const account = { ...watchOnlyAccount(['a']), passwordProtected: true }

    await saveWatchedAddresses(account, ['a', 'b'].map(watched))

    const secrets = [
      { externalDescriptor: 'addr(a)' },
      { externalDescriptor: 'addr(b)' }
    ]
    expect(storeAccountSecrets).toHaveBeenCalledWith(
      account,
      secrets,
      PASSWORD_KEY
    )
    expect(
      useAccountVaultSessionStore.getState().unlockedVaults[ACCOUNT_ID].secrets
    ).toStrictEqual(secrets)
  })

  it('stores nothing for a locked account', async () => {
    const account = { ...watchOnlyAccount(['a', 'b']), passwordProtected: true }

    await expect(saveWatchedAddresses(account, [watched('a')])).rejects.toThrow(
      'locked'
    )
    expect(storeAccountSecrets).not.toHaveBeenCalled()
    expect(updateAccount).not.toHaveBeenCalled()
  })

  it('stores nothing when the same addresses are stored already', async () => {
    await saveWatchedAddresses(
      watchOnlyAccount(['a', 'b']),
      ['a', 'b'].map(watched)
    )

    expect(storeAccountSecrets).not.toHaveBeenCalled()
    expect(updateAccount).not.toHaveBeenCalled()
  })

  it('stores the same addresses again when one is missing', async () => {
    jest
      .mocked(decryptAccountKeySecrets)
      .mockRejectedValue(new Error('no secret in slot 1'))

    await saveWatchedAddresses(
      watchOnlyAccount(['a', 'b']),
      ['a', 'b'].map(watched)
    )

    expect(storeAccountSecrets).toHaveBeenCalledTimes(1)
    expect(updateAccount).toHaveBeenCalledTimes(1)
  })

  it('keeps the account when the secrets cannot be stored', async () => {
    jest.mocked(storeAccountSecrets).mockRejectedValue(new Error('full'))

    await expect(
      saveWatchedAddresses(watchOnlyAccount(['a', 'b']), [watched('a')])
    ).rejects.toThrow('full')
    expect(updateAccount).not.toHaveBeenCalled()
  })
})
