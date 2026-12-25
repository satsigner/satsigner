import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import type { BdkWallet } from 'react-native-bdk-sdk'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { getWalletData } from '@/api/bdk'
import { useAccountWalletLoad } from '@/hooks/useGetAccountWallet'
import { useAccountsStore } from '@/store/accounts'
import { useWalletsStore } from '@/store/wallets'
import type { Account } from '@/types/models/Account'

jest.mock<Partial<typeof import('@/api/bdk')>>('@/api/bdk', () => ({
  getWalletData: jest.fn()
}))

jest.mock<Partial<typeof import('@/utils/decryption')>>(
  '@/utils/decryption',
  () => ({ getAccountWithDecryptedKeys: jest.fn((account) => account) })
)

const ACCOUNT_ID = 'account-1'
const WALLET_DATA = {
  dbPath: '/wallet.db',
  wallet: {} as unknown as BdkWallet
} as Awaited<ReturnType<typeof getWalletData>>

const mountedTrees: ReactTestRenderer[] = []

function addAccount(creationType: Account['keys'][number]['creationType']) {
  useAccountsStore.setState({
    accounts: [
      { id: ACCOUNT_ID, keys: [{ creationType }], network: 'signet' }
    ] as unknown as Account[]
  })
}

function flushTimers() {
  return new Promise<undefined>((resolve) => {
    setTimeout(resolve, 0)
  })
}

async function renderLoad() {
  const result: { current?: ReturnType<typeof useAccountWalletLoad> } = {}
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } }
  })
  function Harness() {
    result.current = useAccountWalletLoad(ACCOUNT_ID)
    return null
  }
  await act(async () => {
    mountedTrees.push(
      create(
        createElement(QueryClientProvider, { client }, createElement(Harness))
      )
    )
    await Promise.resolve()
  })
  await act(flushTimers)
  return result
}

describe('useAccountWalletLoad', () => {
  beforeEach(() => {
    jest.mocked(getWalletData).mockReset()
    useWalletsStore.setState({ wallets: {} })
    addAccount('importMnemonic')
  })

  afterEach(async () => {
    await act(() => {
      for (const tree of mountedTrees.splice(0)) {
        tree.unmount()
      }
    })
  })

  it('returns the wallet once it is loaded', async () => {
    jest.mocked(getWalletData).mockResolvedValue(WALLET_DATA)

    const result = await renderLoad()

    expect(result.current?.wallet).toBeDefined()
    expect(result.current?.hasFailed).toBe(false)
  })

  it('reports a failed load and loads again on request', async () => {
    jest.mocked(getWalletData).mockRejectedValueOnce(new Error('locked'))
    const result = await renderLoad()
    expect(result.current?.hasFailed).toBe(true)

    jest.mocked(getWalletData).mockResolvedValue(WALLET_DATA)
    await act(async () => {
      await result.current?.reload()
    })

    expect(result.current?.wallet).toBeDefined()
    expect(result.current?.hasFailed).toBe(false)
  })

  it('reports an account that has no wallet to load', async () => {
    addAccount('importAddress')

    const result = await renderLoad()

    expect(result.current?.hasFailed).toBe(true)
    expect(getWalletData).not.toHaveBeenCalled()
  })
})
