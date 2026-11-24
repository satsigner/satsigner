import {
  getWalletDbPath,
  getWalletDescriptorsForDb,
  moveWalletDb
} from '@/api/bdk'
import { useAccountsStore } from '@/store/accounts'
import { useWalletsStore } from '@/store/wallets'
import type { Account } from '@/types/models/Account'
import {
  changeAccountPassword,
  removeAccountPassword,
  setAccountPassword
} from '@/utils/accountPassword'
import {
  changeAccountPasswordFlow,
  protectAccountWithPassword,
  removeAccountPasswordFlow
} from '@/utils/accountPasswordFlow'
import {
  cancelAccountSync,
  waitForAccountSyncWork
} from '@/utils/accountSyncRuns'
import { getAccountWithDecryptedKeys } from '@/utils/decryption'

jest.mock<typeof import('@/api/bdk')>('@/api/bdk', () => ({
  getWalletDbPath: jest.fn(),
  getWalletDescriptorsForDb: jest.fn(),
  moveWalletDb: jest.fn()
}))
jest.mock<typeof import('@/utils/accountPassword')>(
  '@/utils/accountPassword',
  () => ({
    changeAccountPassword: jest.fn(),
    removeAccountPassword: jest.fn(),
    setAccountPassword: jest.fn()
  })
)
jest.mock<typeof import('@/utils/accountSyncRuns')>(
  '@/utils/accountSyncRuns',
  () => ({
    cancelAccountSync: jest.fn(),
    waitForAccountSyncWork: jest.fn()
  })
)
jest.mock<typeof import('@/utils/decryption')>('@/utils/decryption', () => ({
  getAccountWithDecryptedKeys: jest.fn()
}))
jest.mock<typeof import('@/store/accounts')>('@/store/accounts', () => ({
  useAccountsStore: { getState: jest.fn() }
}))

const OLD_DB = '/wallets/private.sqlite'
const NEW_DB = '/wallets/public.sqlite'
const updateAccount = jest.fn()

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
    jest.mocked(useAccountsStore.getState).mockReturnValue({
      ...jest
        .requireActual<typeof import('@/store/accounts')>('@/store/accounts')
        .useAccountsStore.getInitialState(),
      accounts: [account],
      updateAccount
    })
    jest.mocked(waitForAccountSyncWork).mockResolvedValue(true)
    jest.mocked(getAccountWithDecryptedKeys).mockResolvedValue({
      ...account,
      keys: [{ ...account.keys[0], secret: {} }]
    })
    jest
      .mocked(getWalletDescriptorsForDb)
      .mockResolvedValue(['wpkh(pub/0/*)', 'wpkh(pub/1/*)'])
    jest.mocked(getWalletDbPath).mockResolvedValue(NEW_DB)
    useWalletsStore.setState({
      addresses: {},
      dbPaths: { [account.id]: OLD_DB },
      wallets: {}
    })
  })

  it('stops syncing, seals the keys, marks the account and keeps its history', async () => {
    await protectAccountWithPassword(account, 'Correct-Horse9')

    expect(cancelAccountSync).toHaveBeenCalledWith(account.id)
    expect(setAccountPassword).toHaveBeenCalledWith(
      account,
      'Correct-Horse9',
      expect.any(Function)
    )
    expect(updateAccount).toHaveBeenCalledWith({
      ...account,
      passwordProtected: true
    })
    expect(useWalletsStore.getState().dbPaths[account.id]).toBeUndefined()
    expect(moveWalletDb).toHaveBeenCalledWith(OLD_DB, NEW_DB)
  })

  it('moves the history back when the password is removed', async () => {
    jest.mocked(removeAccountPassword).mockResolvedValue(true)

    await expect(
      removeAccountPasswordFlow(account, 'Correct-Horse9')
    ).resolves.toBe(true)

    expect(updateAccount).toHaveBeenCalledWith({
      ...account,
      passwordProtected: false
    })
    expect(moveWalletDb).toHaveBeenCalledWith(OLD_DB, NEW_DB)
  })

  it('changes nothing on a wrong password', async () => {
    jest.mocked(removeAccountPassword).mockResolvedValue(false)
    jest.mocked(changeAccountPassword).mockResolvedValue(false)

    await expect(
      removeAccountPasswordFlow(account, 'Wrong-Pass1')
    ).resolves.toBe(false)
    await expect(
      changeAccountPasswordFlow(account, 'Wrong-Pass1', 'Battery-Staple7')
    ).resolves.toBe(false)

    expect(updateAccount).not.toHaveBeenCalled()
    expect(moveWalletDb).not.toHaveBeenCalled()
  })
})
