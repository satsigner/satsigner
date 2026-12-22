import type { UseQueryResult } from '@tanstack/react-query'
import { createElement } from 'react'
import { __resetPayjoinMock } from 'react-native-payjoin'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { createReceivePayjoinSession } from '@/api/payjoin'
import { useArkOnchainAddress } from '@/hooks/useArkBoard'
import {
  hasLiveBoardPayjoin,
  useArkBoardPayjoin
} from '@/hooks/useArkBoardPayjoin'
import { usePayjoinReceiver } from '@/hooks/usePayjoinReceiver'
import {
  getPayjoinDeps,
  usePayjoinSessionsStore
} from '@/store/payjoinSessions'
import type { ArkAccount } from '@/types/models/Ark'
import type { PayjoinSession } from '@/types/payjoin'

jest.mock<typeof import('@/api/ark')>('@/api/ark', () => ({
  boardArkPsbt: jest.fn(),
  getArkBoardFundingAddress: jest.fn()
}))
jest.mock<typeof import('@tanstack/react-query')>(
  '@tanstack/react-query',
  () => ({ useQueryClient: jest.fn() })
)
jest.mock<typeof import('sonner-native')>('sonner-native', () => ({
  toast: { info: jest.fn() }
}))
jest.mock<typeof import('@/hooks/useArkBoard')>('@/hooks/useArkBoard', () => ({
  invalidateArkBoardQueries: jest.fn(() => Promise.resolve()),
  useArkOnchainAddress: jest.fn()
}))
jest.mock<typeof import('@/hooks/usePayjoinReceiver')>(
  '@/hooks/usePayjoinReceiver',
  () => ({ usePayjoinReceiver: jest.fn() })
)

const useArkOnchainAddressMock = jest.mocked(useArkOnchainAddress)
const usePayjoinReceiverMock = jest.mocked(usePayjoinReceiver)

type BoardPayjoin = ReturnType<typeof useArkBoardPayjoin>
type Receiver = ReturnType<typeof usePayjoinReceiver>

const BOARDING_WALLET_ADDRESS = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'
const ACCOUNT: ArkAccount = {
  bitcoinAccountId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  id: 'ark1',
  name: 'Ark',
  network: 'signet',
  serverId: 'second'
}

const refetchAddress = jest.fn(() => Promise.resolve())
const restartSession = jest.fn(() => Promise.resolve())
const mounted: ReactTestRenderer[] = []

function createSession(accountId: string, withBoard: boolean) {
  return createReceivePayjoinSession({
    accountId,
    address: BOARDING_WALLET_ADDRESS,
    board: withBoard ? { serverId: 'second' } : undefined,
    deps: getPayjoinDeps(),
    network: 'signet'
  })
}

function mockReceiver(receiver: Partial<Receiver>) {
  usePayjoinReceiverMock.mockReturnValue({
    canContribute: false,
    canUsePayjoin: true,
    lastPolledAt: null,
    negotiating: false,
    payjoinUri: undefined,
    restartSession,
    session: null,
    startError: undefined,
    starting: false,
    statusLabelKey: null,
    ...receiver
  })
}

function mockAddress(query: { data?: string; error?: Error }) {
  useArkOnchainAddressMock.mockReturnValue({
    data: query.data,
    error: query.error ?? null,
    isLoading: false,
    refetch: refetchAddress
  } as unknown as UseQueryResult<string, Error>)
}

async function renderBoardPayjoin(selected: boolean) {
  const ref: { current: BoardPayjoin | null } = { current: null }
  function Harness(props: { selected: boolean }) {
    ref.current = useArkBoardPayjoin(ACCOUNT, props.selected)
    return null
  }
  function render(nextSelected: boolean) {
    return createElement(Harness, { selected: nextSelected })
  }
  await act(async () => {
    mounted.push(create(render(selected)))
  })
  return {
    ref,
    select: (nextSelected: boolean) =>
      act(async () => {
        mounted.at(-1)?.update(render(nextSelected))
      })
  }
}

function lastReceiverParams() {
  return usePayjoinReceiverMock.mock.lastCall?.[0]
}

describe('useArkBoardPayjoin', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockAddress({ data: BOARDING_WALLET_ADDRESS })
    mockReceiver({})
  })

  afterEach(async () => {
    await act(async () => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
  })

  it('makes a mailbox only once the tab opens, and keeps it on the other tabs', async () => {
    const { select } = await renderBoardPayjoin(false)
    expect(lastReceiverParams()?.address).toBeUndefined()

    await select(true)
    expect(lastReceiverParams()).toMatchObject({
      address: BOARDING_WALLET_ADDRESS,
      board: { serverId: 'second' },
      network: 'signet'
    })

    await select(false)
    expect(lastReceiverParams()?.address).toBe(BOARDING_WALLET_ADDRESS)
  })

  it('tells a payment that fell back apart from an error', async () => {
    mockReceiver({
      session: {
        error: 'server rejected board',
        id: 'pj1',
        status: 'fallback'
      } as PayjoinSession
    })

    const { ref } = await renderBoardPayjoin(true)

    expect(ref.current).toMatchObject({
      completed: false,
      error: undefined,
      fellBack: true
    })
  })

  it('shows why the QR could not start, and starts another one', async () => {
    mockReceiver({ startError: 'all relays failed' })
    const { ref } = await renderBoardPayjoin(true)
    expect(ref.current?.error).toBe('all relays failed')

    ref.current?.restart()
    expect(restartSession).toHaveBeenCalledTimes(1)
    expect(refetchAddress).not.toHaveBeenCalled()
  })

  it('asks for the boarding wallet address again when that failed', async () => {
    mockAddress({ error: new Error('wallet closed') })
    const { ref } = await renderBoardPayjoin(true)
    expect(ref.current?.error).toBe('wallet closed')

    ref.current?.restart()
    expect(refetchAddress).toHaveBeenCalledTimes(1)
    expect(restartSession).not.toHaveBeenCalled()
  })
})

describe('hasLiveBoardPayjoin', () => {
  beforeEach(() => {
    __resetPayjoinMock()
    usePayjoinSessionsStore.getState().clearAll()
  })

  it('is true while a board QR of the account is still live', async () => {
    await createSession('ark1', true)
    expect(hasLiveBoardPayjoin('ark1')).toBe(true)
  })

  it('is false once that QR has ended', async () => {
    const session = await createSession('ark1', true)
    usePayjoinSessionsStore
      .getState()
      .upsertSession({ ...session, status: 'fallback' })
    expect(hasLiveBoardPayjoin('ark1')).toBe(false)
  })

  it('is false for another account, a plain receive or no account', async () => {
    await createSession('ark1', true)
    await createSession('btc1', false)
    expect(hasLiveBoardPayjoin('ark2')).toBe(false)
    expect(hasLiveBoardPayjoin('btc1')).toBe(false)
    expect(hasLiveBoardPayjoin(undefined)).toBe(false)
  })
})
