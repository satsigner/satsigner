import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { fetchArkBalance } from '@/api/ark'
import { useArkSpendableBalance } from '@/hooks/useArkSpendableBalance'
import { ensureArkWalletOpen } from '@/services/arkWallet'
import { useArkStore } from '@/store/ark'
import { useBlockchainStore } from '@/store/blockchain'

jest.mock<Partial<typeof import('@/api/ark')>>('@/api/ark', () => ({
  __esModule: true,
  fetchArkBalance: jest.fn()
}))

jest.mock<Partial<typeof import('@/services/arkWallet')>>(
  '@/services/arkWallet',
  () => ({
    __esModule: true,
    ensureArkWalletOpen: jest.fn()
  })
)

const ACCOUNT_ID = 'ark-1'
const SPENDABLE_SATS = 5000
const BALANCE = {
  claimableLightningReceiveSats: 0,
  pendingBoardSats: 0,
  pendingExitSats: 0,
  pendingInRoundSats: 0,
  pendingLightningSendSats: 0,
  spendableSats: SPENDABLE_SATS
}

type SpendableBalance = ReturnType<typeof useArkSpendableBalance>

const mounted: ReactTestRenderer[] = []

function flushQueries() {
  return act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
  })
}

async function renderSpendableBalance(queryClient: QueryClient) {
  const result: { current: SpendableBalance | null } = { current: null }
  function Harness() {
    result.current = useArkSpendableBalance(ACCOUNT_ID)
    return null
  }
  await act(async () => {
    mounted.push(
      create(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(Harness)
        )
      )
    )
  })
  await flushQueries()
  await flushQueries()
  return result
}

async function retry(result: { current: SpendableBalance | null }) {
  act(() => {
    result.current?.retry()
  })
  await flushQueries()
  await flushQueries()
}

describe('useArkSpendableBalance', () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false } }
  })

  beforeEach(() => {
    useArkStore.getState().clearAllData()
    const { configs, updateConfig } = useBlockchainStore.getState()
    updateConfig('signet', { ...configs.signet.config, connectionMode: 'auto' })
    useArkStore.getState().addAccount({
      bitcoinAccountId: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      id: ACCOUNT_ID,
      name: 'Test',
      network: 'signet',
      serverId: 'second'
    })
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
    queryClient.clear()
    jest.resetAllMocks()
  })

  it('reports a wallet that failed to open and reopens it on retry', async () => {
    jest
      .mocked(ensureArkWalletOpen)
      .mockRejectedValueOnce(new Error('open failed'))
      .mockResolvedValue(true)
    jest.mocked(fetchArkBalance).mockResolvedValue(BALANCE)

    const result = await renderSpendableBalance(queryClient)

    expect(result.current?.isError).toBe(true)
    expect(result.current?.spendableSats).toBeUndefined()
    expect(fetchArkBalance).not.toHaveBeenCalled()

    await retry(result)

    expect(ensureArkWalletOpen).toHaveBeenCalledTimes(2)
    expect(result.current?.isError).toBe(false)
    expect(result.current?.spendableSats).toBe(SPENDABLE_SATS)
  })

  it('refetches only the balance when the balance request failed', async () => {
    jest.mocked(ensureArkWalletOpen).mockResolvedValue(true)
    jest
      .mocked(fetchArkBalance)
      .mockRejectedValueOnce(new Error('balance failed'))
      .mockResolvedValue(BALANCE)

    const result = await renderSpendableBalance(queryClient)

    expect(result.current?.isError).toBe(true)
    expect(result.current?.spendableSats).toBeUndefined()

    await retry(result)

    expect(ensureArkWalletOpen).toHaveBeenCalledTimes(1)
    expect(fetchArkBalance).toHaveBeenCalledTimes(2)
    expect(result.current?.isError).toBe(false)
    expect(result.current?.spendableSats).toBe(SPENDABLE_SATS)
  })
})
