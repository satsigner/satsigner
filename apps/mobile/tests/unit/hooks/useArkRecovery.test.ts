import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { ARK_RECOVERY_POLL_INTERVAL_MS } from '@/constants/ark'
import { useArkRecovery } from '@/hooks/useArkRecovery'
import { checkArkRecovery } from '@/services/arkWallet'
import { useArkStore } from '@/store/ark'
import { useBlockchainStore } from '@/store/blockchain'
import { required } from '@/tests/utils/required'
import { invalidateArkAccountQueries } from '@/utils/arkSync'

jest.mock<Partial<typeof import('@/services/arkWallet')>>(
  '@/services/arkWallet',
  () => ({
    __esModule: true,
    checkArkRecovery: jest.fn(),
    ensureArkWalletOpen: jest.fn(() => Promise.resolve<true>(true))
  })
)

jest.mock<Partial<typeof import('@/utils/arkSync')>>('@/utils/arkSync', () => ({
  __esModule: true,
  invalidateArkAccountQueries: jest.fn(() => Promise.resolve())
}))

const ACCOUNT_ID = 'ark-1'

const mounted: ReactTestRenderer[] = []

async function renderRecovery() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  const result: { current: ReturnType<typeof useArkRecovery> | null } = {
    current: null
  }
  function Harness() {
    result.current = useArkRecovery(ACCOUNT_ID)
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
    await jest.advanceTimersByTimeAsync(0)
  })
  await advance(1)
  await advance(1)
  return () => required(result.current)
}

function advance(ms: number) {
  return act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
}

describe('useArkRecovery', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    useArkStore.getState().clearAllData()
    const { configs, updateConfig } = useBlockchainStore.getState()
    updateConfig('signet', { ...configs.signet.config, connectionMode: 'auto' })
    useArkStore.getState().addAccount({
      bitcoinAccountId: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      id: ACCOUNT_ID,
      name: 'Ark',
      network: 'signet',
      serverId: 'second'
    })
  })

  afterEach(async () => {
    await act(() => {
      for (const tree of mounted.splice(0)) {
        tree.unmount()
      }
    })
    jest.useRealTimers()
  })

  it('checks a pending recovery until it ends and reloads what came back', async () => {
    jest
      .mocked(checkArkRecovery)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    const getRecovery = await renderRecovery()
    expect(getRecovery().isPending).toBe(true)
    expect(invalidateArkAccountQueries).not.toHaveBeenCalled()

    await advance(ARK_RECOVERY_POLL_INTERVAL_MS)
    expect(getRecovery().isPending).toBe(false)
    expect(invalidateArkAccountQueries).toHaveBeenCalledTimes(1)

    await advance(ARK_RECOVERY_POLL_INTERVAL_MS)
    expect(checkArkRecovery).toHaveBeenCalledTimes(2)
  })

  it('checks a wallet with no recovery only once', async () => {
    jest.mocked(checkArkRecovery).mockResolvedValue(false)
    const getRecovery = await renderRecovery()
    await advance(ARK_RECOVERY_POLL_INTERVAL_MS)
    expect(getRecovery().isPending).toBe(false)
    expect(checkArkRecovery).toHaveBeenCalledTimes(1)
    expect(invalidateArkAccountQueries).not.toHaveBeenCalled()
  })

  it('checks again after a check that failed', async () => {
    jest
      .mocked(checkArkRecovery)
      .mockRejectedValueOnce(new Error('released'))
      .mockResolvedValueOnce(true)
    const getRecovery = await renderRecovery()
    expect(getRecovery().isPending).toBe(false)

    await advance(ARK_RECOVERY_POLL_INTERVAL_MS)
    await advance(1)
    expect(getRecovery().isPending).toBe(true)
  })

  it('shows a saved issue until the user dismisses it', async () => {
    jest.mocked(checkArkRecovery).mockResolvedValue(false)
    useArkStore.getState().setRecoveryIssue(ACCOUNT_ID, 'incomplete')
    const getRecovery = await renderRecovery()
    expect(getRecovery().issue).toBe('incomplete')

    await act(() => getRecovery().dismissIssue())
    expect(getRecovery().issue).toBeUndefined()

    await act(() =>
      useArkStore.getState().setRecoveryIssue(ACCOUNT_ID, 'incomplete')
    )
    expect(getRecovery().issue).toBeUndefined()
  })
})
