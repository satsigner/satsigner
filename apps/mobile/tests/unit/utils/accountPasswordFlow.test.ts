jest.mock<typeof import('react-native-quick-crypto')>(
  'react-native-quick-crypto',
  () => {
    const nodeCrypto = jest.requireActual('node:crypto')
    const shared = jest.requireActual(
      '../../../__mocks__/react-native-quick-crypto'
    ).default
    return {
      Buffer: jest.requireActual('node:buffer').Buffer,
      __esModule: true,
      default: {
        ...shared,
        createCipheriv: (alg: string, key: Uint8Array, iv: Uint8Array) =>
          nodeCrypto.createCipheriv(alg, key, iv),
        createDecipheriv: (alg: string, key: Uint8Array, iv: Uint8Array) =>
          nodeCrypto.createDecipheriv(alg, key, iv)
      }
    }
  }
)

import { deleteWalletDb } from '@/api/bdk'
import { writeLockedAccount } from '@/db/mutations/accounts'
import { getAccountLockedData } from '@/db/queries/accounts'
import { clearAccountStatusHashCache } from '@/storage/electrumStatusCache'
import { useAccountsStore } from '@/store/accounts'
import {
  isAccountVaultUnlocked,
  useAccountVaultSessionStore
} from '@/store/accountVaultSession'
import { useWalletsStore } from '@/store/wallets'
import type { Account } from '@/types/models/Account'
import {
  changeAccountPassword,
  removeAccountPassword,
  setAccountPassword,
  unlockAccountSecretsWithKey
} from '@/utils/accountPassword'
import {
  changeAccountPasswordFlow,
  lockAccountVaultFlow,
  lockAllAccountVaultsFlow,
  protectAccountWithPassword,
  removeAccountPasswordFlow,
  unlockAccountVaultFlow
} from '@/utils/accountPasswordFlow'
import {
  cancelAccountSync,
  waitForAccountSyncWork
} from '@/utils/accountSyncRuns'

jest.mock<typeof import('@/api/bdk')>('@/api/bdk', () => ({
  deleteWalletDb: jest.fn()
}))
jest.mock<typeof import('@/db/mutations/accounts')>(
  '@/db/mutations/accounts',
  () => ({
    writeLockedAccount: jest.fn()
  })
)
jest.mock<typeof import('@/db/queries/accounts')>(
  '@/db/queries/accounts',
  () => ({
    getAccountLockedData: jest.fn(),
    getAccounts: jest.fn(() => [])
  })
)
jest.mock<typeof import('@/utils/accountPassword')>(
  '@/utils/accountPassword',
  () => ({
    changeAccountPassword: jest.fn(),
    removeAccountPassword: jest.fn(),
    setAccountPassword: jest.fn(),
    unlockAccountSecretsWithKey: jest.fn()
  })
)
jest.mock<typeof import('@/utils/accountSyncRuns')>(
  '@/utils/accountSyncRuns',
  () => ({
    cancelAccountSync: jest.fn(),
    waitForAccountSyncWork: jest.fn()
  })
)
jest.mock<typeof import('@/storage/electrumStatusCache')>(
  '@/storage/electrumStatusCache',
  () => ({
    ...jest.requireActual<typeof import('@/storage/electrumStatusCache')>(
      '@/storage/electrumStatusCache'
    ),
    clearAccountStatusHashCache: jest.fn()
  })
)
jest.mock<typeof import('@/store/accounts')>('@/store/accounts', () => ({
  useAccountsStore: { getState: jest.fn() }
}))

const OLD_DB = '/wallets/private.sqlite'
const updateAccount = jest.fn()
const scrubLockedAccountInStore = jest.fn()
const FAKE_VAULT = {
  passwordKey: { kdf: 'pbkdf2:i=1', key: 'a'.repeat(64), salt: 'b'.repeat(32) },
  secrets: [{ mnemonic: 'abandon about' }]
}

const account: Account = {
  addresses: [],
  createdAt: new Date('2024-01-01'),
  displayIndex: 0,
  id: 'acc-1',
  keyCount: 1,
  keys: [
    {
      creationType: 'importMnemonic',
      index: 0,
      iv: '',
      scriptVersion: 'P2WPKH',
      secret: ''
    }
  ],
  keysRequired: 1,
  labels: {},
  name: 'Savings',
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

describe('account password flows', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useAccountVaultSessionStore.getState().clearAllUnlockedVaults()
    jest.mocked(useAccountsStore.getState).mockReturnValue({
      ...jest
        .requireActual<typeof import('@/store/accounts')>('@/store/accounts')
        .useAccountsStore.getInitialState(),
      accounts: [account],
      scrubLockedAccountInStore,
      updateAccount
    })
    jest.mocked(waitForAccountSyncWork).mockResolvedValue(true)
    jest.mocked(setAccountPassword).mockResolvedValue(FAKE_VAULT)
    useWalletsStore.setState({
      addresses: {},
      dbPaths: { [account.id]: OLD_DB },
      wallets: {}
    })
  })

  it('stops syncing, deletes the BDK DB, seals the keys and marks the account protected', async () => {
    await protectAccountWithPassword(account, 'Correct-Horse9')

    expect(cancelAccountSync).toHaveBeenCalledWith(account.id)
    expect(deleteWalletDb).toHaveBeenCalledWith(OLD_DB)
    expect(clearAccountStatusHashCache).toHaveBeenCalledWith(account.id)
    expect(setAccountPassword).toHaveBeenCalledWith(account, 'Correct-Horse9')
    expect(isAccountVaultUnlocked(account.id)).toBe(true)
    expect(updateAccount).toHaveBeenCalledWith({
      ...account,
      passwordProtected: true
    })
    expect(useWalletsStore.getState().dbPaths[account.id]).toBeUndefined()
  })

  it('locks the vault, deletes the BDK DB and scrubs the in-memory account', async () => {
    useAccountVaultSessionStore
      .getState()
      .setUnlockedVault(account.id, FAKE_VAULT)

    await lockAccountVaultFlow(account.id)

    expect(cancelAccountSync).toHaveBeenCalledWith(account.id)
    expect(deleteWalletDb).toHaveBeenCalledWith(OLD_DB)
    expect(clearAccountStatusHashCache).toHaveBeenCalledWith(account.id)
    expect(isAccountVaultUnlocked(account.id)).toBe(false)
    expect(scrubLockedAccountInStore).toHaveBeenCalledWith(account.id)
  })

  it('locks every vault even when closing one wallet fails', async () => {
    const other = { ...account, id: 'acc-2' }
    useAccountVaultSessionStore
      .getState()
      .setUnlockedVault(account.id, FAKE_VAULT)
    useAccountVaultSessionStore
      .getState()
      .setUnlockedVault(other.id, FAKE_VAULT)
    jest
      .mocked(waitForAccountSyncWork)
      .mockRejectedValueOnce(new Error('sync stuck'))

    await lockAllAccountVaultsFlow()

    expect(isAccountVaultUnlocked(account.id)).toBe(false)
    expect(isAccountVaultUnlocked(other.id)).toBe(false)
    expect(scrubLockedAccountInStore).toHaveBeenCalledWith(account.id)
    expect(scrubLockedAccountInStore).toHaveBeenCalledWith(other.id)
  })

  it('restores plaintext storage when the password is removed', async () => {
    useAccountVaultSessionStore
      .getState()
      .setUnlockedVault(account.id, FAKE_VAULT)
    jest.mocked(removeAccountPassword).mockResolvedValue(FAKE_VAULT.secrets)

    await expect(
      removeAccountPasswordFlow(account, 'Correct-Horse9')
    ).resolves.toBe(true)

    expect(isAccountVaultUnlocked(account.id)).toBe(false)
    expect(updateAccount).toHaveBeenCalledWith({
      ...account,
      passwordProtected: false
    })
  })

  it('re-seals locked_data when the password is changed', async () => {
    jest.mocked(changeAccountPassword).mockResolvedValue(FAKE_VAULT)

    await expect(
      changeAccountPasswordFlow(account, 'Correct-Horse9', 'Battery-Staple7')
    ).resolves.toBe(true)

    expect(writeLockedAccount).toHaveBeenCalledWith(account, expect.any(String))
  })

  it('changes nothing on a wrong password', async () => {
    jest.mocked(removeAccountPassword).mockResolvedValue(null)
    jest.mocked(changeAccountPassword).mockResolvedValue(null)

    await expect(
      removeAccountPasswordFlow(account, 'Wrong-Pass1')
    ).resolves.toBe(false)
    await expect(
      changeAccountPasswordFlow(account, 'Wrong-Pass1', 'Battery-Staple7')
    ).resolves.toBe(false)

    expect(updateAccount).not.toHaveBeenCalled()
    expect(writeLockedAccount).not.toHaveBeenCalled()
  })

  it('reports a wrong password when the keys do not open', async () => {
    jest.mocked(unlockAccountSecretsWithKey).mockResolvedValue(null)

    await expect(
      unlockAccountVaultFlow(account.id, 'Wrong-Pass1')
    ).resolves.toStrictEqual({ kind: 'wrongPassword' })
  })

  it('does not count unreadable account data as a wrong password', async () => {
    jest.mocked(unlockAccountSecretsWithKey).mockResolvedValue(FAKE_VAULT)
    jest.mocked(getAccountLockedData).mockReturnValue({
      cipher: 'AAAA',
      iv: '00'.repeat(12),
      kdf: FAKE_VAULT.passwordKey.kdf,
      salt: FAKE_VAULT.passwordKey.salt,
      tag: '00'.repeat(16),
      v: 1
    })

    await expect(
      unlockAccountVaultFlow(account.id, 'Correct-Horse9')
    ).resolves.toStrictEqual({ kind: 'failed' })
    expect(isAccountVaultUnlocked(account.id)).toBe(false)
  })

  it('drops an unlock that finishes after the app locked', async () => {
    jest.mocked(unlockAccountSecretsWithKey).mockImplementation(() => {
      useAccountVaultSessionStore.getState().clearAllUnlockedVaults()
      return Promise.resolve(FAKE_VAULT)
    })

    await expect(
      unlockAccountVaultFlow(account.id, 'Correct-Horse9')
    ).resolves.toStrictEqual({ kind: 'failed' })
    expect(isAccountVaultUnlocked(account.id)).toBe(false)
  })
})
