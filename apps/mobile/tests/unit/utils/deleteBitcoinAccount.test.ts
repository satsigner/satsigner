import { deleteWalletDb } from '@/api/bdk'
import { useAccountsStore } from '@/store/accounts'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'
import { useWalletsStore } from '@/store/wallets'
import type { PayjoinSession } from '@/types/payjoin'
import {
  cancelAccountSync,
  waitForAccountSyncWork
} from '@/utils/accountSyncRuns'
import { deleteBitcoinAccount } from '@/utils/deleteBitcoinAccount'

jest.mock<typeof import('@/api/bdk')>('@/api/bdk', () => ({
  deleteWalletDb: jest.fn()
}))
jest.mock<typeof import('@/store/accounts')>('@/store/accounts', () => ({
  useAccountsStore: { getState: jest.fn() }
}))
jest.mock<typeof import('@/utils/accountSyncRuns')>(
  '@/utils/accountSyncRuns',
  () => ({
    cancelAccountSync: jest.fn(),
    waitForAccountSyncWork: jest.fn()
  })
)

const deleteAccount = jest.fn()

function session(id: string, accountId: string): PayjoinSession {
  return {
    accountId,
    address: 'bc1q',
    createdAt: 0,
    expiresAt: 0,
    id,
    pjEndpoint: '',
    pjos: 0,
    protocol: 'v2',
    role: 'receiver',
    status: 'waiting',
    updatedAt: 0,
    uri: ''
  }
}

describe('deleteBitcoinAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(useAccountsStore.getState).mockReturnValue({
      ...jest
        .requireActual<typeof import('@/store/accounts')>('@/store/accounts')
        .useAccountsStore.getInitialState(),
      deleteAccount
    })
    jest.mocked(waitForAccountSyncWork).mockResolvedValue(true)
    useWalletsStore.setState({
      addresses: {},
      dbPaths: { a: '/wallets/a.sqlite', b: '/wallets/b.sqlite' },
      wallets: {}
    })
    usePayjoinSessionsStore.setState({
      sessions: [session('s1', 'a'), session('s2', 'b')]
    })
  })

  it('cancels the sync and waits for it before deleting anything', async () => {
    const order: string[] = []
    function recordCancel() {
      order.push('cancel')
    }
    function recordDelete() {
      order.push('delete')
    }
    jest.mocked(cancelAccountSync).mockImplementation(recordCancel)
    jest.mocked(waitForAccountSyncWork).mockImplementation(() => {
      order.push('wait')
      return Promise.resolve(true)
    })
    deleteAccount.mockImplementation(recordDelete)

    await deleteBitcoinAccount('a')

    expect(order).toStrictEqual(['cancel', 'wait', 'delete'])
  })

  it('removes the account, its wallet, its database and its payjoin sessions', async () => {
    await deleteBitcoinAccount('a')

    expect(deleteAccount).toHaveBeenCalledWith('a')
    expect(useWalletsStore.getState().dbPaths).toStrictEqual({
      b: '/wallets/b.sqlite'
    })
    expect(deleteWalletDb).toHaveBeenCalledWith('/wallets/a.sqlite')
    expect(
      usePayjoinSessionsStore.getState().sessions.map((s) => s.id)
    ).toStrictEqual(['s2'])
  })

  it('skips the database when the wallet was never loaded', async () => {
    useWalletsStore.setState({ dbPaths: {} })

    await deleteBitcoinAccount('a')

    expect(deleteWalletDb).not.toHaveBeenCalled()
    expect(deleteAccount).toHaveBeenCalledWith('a')
  })
})
