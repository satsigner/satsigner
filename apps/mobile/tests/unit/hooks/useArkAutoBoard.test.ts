import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import * as arkApi from '@/api/ark'
import { useArkAutoBoard } from '@/hooks/useArkBoard'
import type { ArkAutoBoard } from '@/hooks/useArkBoard'
import {
  ensureArkWalletOpen,
  fetchArkOnchainWalletIdentity
} from '@/services/arkWallet'
import { useAccountsStore } from '@/store/accounts'
import { useArkStore } from '@/store/ark'
import { useBlockchainStore } from '@/store/blockchain'
import type { Account } from '@/types/models/Account'
import { createLockedAccountStub } from '@/utils/accountVaultData'

jest.mock<Partial<typeof import('@/api/ark')>>('@/api/ark', () => ({
  __esModule: true,
  boardArk: jest.fn(),
  fetchArkBalance: jest.fn(),
  fetchArkOnchainBalance: jest.fn(),
  fetchArkServerInfo: jest.fn()
}))

jest.mock<Partial<typeof import('@/services/arkWallet')>>(
  '@/services/arkWallet',
  () => ({
    __esModule: true,
    ensureArkWalletOpen: jest.fn(),
    fetchArkOnchainWalletIdentity: jest.fn()
  })
)

jest.mock<Partial<typeof import('@/utils/arkSync')>>('@/utils/arkSync', () => ({
  __esModule: true,
  syncArkAccountAndInvalidate: jest.fn()
}))

const ACCOUNT_ID = 'ark-1'
const FIRST_ADDRESS = 'tb1p-first'
const CONFIRMED_SATS = 14_000
const MIN_BOARD_SATS = 1000
const TAPROOT_ACCOUNT = {
  addresses: [{ address: FIRST_ADDRESS }],
  id: 'taproot-1',
  keys: [{ creationType: 'importMnemonic', scriptVersion: 'P2TR' }],
  name: 'Savings',
  network: 'signet',
  policyType: 'singlesig'
} as unknown as Account
const LOCKED_ACCOUNT = createLockedAccountStub({
  createdAt: new Date(0),
  displayIndex: 0,
  id: 'locked-1',
  name: 'Locked',
  network: 'signet'
})
const UNLOCKED_ACCOUNT = {
  ...TAPROOT_ACCOUNT,
  addresses: [{ address: 'tb1p-other' }],
  id: LOCKED_ACCOUNT.id,
  name: LOCKED_ACCOUNT.name,
  passwordProtected: true
} as unknown as Account

const mounted: ReactTestRenderer[] = []

function flushQueries() {
  return act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 10)
    })
  })
}

async function renderAutoBoard() {
  const queryClient = new QueryClient({
    defaultOptions: {
      mutations: { gcTime: 0 },
      queries: { gcTime: 0, retry: false }
    }
  })
  const result: { current: ArkAutoBoard | null } = { current: null }
  function Harness() {
    result.current = useArkAutoBoard({ accountId: ACCOUNT_ID, enabled: true })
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
    await Promise.resolve()
  })
  await flushQueries()
  await flushQueries()
  return result
}

describe('useArkAutoBoard', () => {
  beforeEach(() => {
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
    useAccountsStore.setState({ accounts: [] })
    jest.mocked(ensureArkWalletOpen).mockResolvedValue(true)
    jest.mocked(fetchArkOnchainWalletIdentity).mockResolvedValue({
      fingerprint: 'aabbccdd',
      firstAddress: FIRST_ADDRESS,
      network: 'signet'
    })
    jest.mocked(arkApi.fetchArkOnchainBalance).mockResolvedValue({
      confirmedSats: CONFIRMED_SATS,
      pendingSats: 0
    } as Awaited<ReturnType<typeof arkApi.fetchArkOnchainBalance>>)
    jest.mocked(arkApi.fetchArkServerInfo).mockResolvedValue({
      minBoardAmountSats: MIN_BOARD_SATS
    } as Awaited<ReturnType<typeof arkApi.fetchArkServerInfo>>)
    jest.mocked(arkApi.fetchArkBalance).mockResolvedValue({
      pendingExitSats: 0
    } as Awaited<ReturnType<typeof arkApi.fetchArkBalance>>)
    jest
      .mocked(arkApi.boardArk)
      .mockResolvedValue({} as Awaited<ReturnType<typeof arkApi.boardArk>>)
  })

  afterEach(async () => {
    await act(async () => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
      await Promise.resolve()
    })
  })

  it('boards coins that belong to the Ark wallet alone', async () => {
    const result = await renderAutoBoard()

    expect(arkApi.boardArk).toHaveBeenCalledTimes(1)
    expect(result.current?.conflict).toBeUndefined()
  })

  it('leaves the coins when a Taproot account uses the same seed', async () => {
    useAccountsStore.setState({ accounts: [TAPROOT_ACCOUNT] })

    const result = await renderAutoBoard()

    expect(result.current?.status).toBe('readyToBoard')
    expect(result.current?.conflict).toStrictEqual({
      accountName: TAPROOT_ACCOUNT.name,
      reason: 'sharedSeed'
    })
    expect(arkApi.boardArk).not.toHaveBeenCalled()
  })

  it('waits for a locked account and boards once its keys are clear', async () => {
    useAccountsStore.setState({ accounts: [LOCKED_ACCOUNT] })

    const result = await renderAutoBoard()

    expect(result.current?.conflict).toStrictEqual({
      accountName: LOCKED_ACCOUNT.name,
      reason: 'locked'
    })
    expect(arkApi.boardArk).not.toHaveBeenCalled()

    act(() => {
      useAccountsStore.setState({ accounts: [UNLOCKED_ACCOUNT] })
    })
    await flushQueries()

    expect(result.current?.conflict).toBeUndefined()
    expect(arkApi.boardArk).toHaveBeenCalledTimes(1)
  })

  it('leaves the coins while it is unknown who shares the seed', async () => {
    jest
      .mocked(fetchArkOnchainWalletIdentity)
      .mockRejectedValue(new Error('secure storage unavailable'))

    const result = await renderAutoBoard()

    expect(result.current?.status).toBe('readyToBoard')
    expect(arkApi.boardArk).not.toHaveBeenCalled()
  })
})
