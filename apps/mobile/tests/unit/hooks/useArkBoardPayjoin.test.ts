import type { UseQueryResult } from '@tanstack/react-query'
import { createElement } from 'react'
import { __resetPayjoinMock } from 'react-native-payjoin'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'
import { toast } from 'sonner-native'

import { createReceivePayjoinSession } from '@/api/payjoin'
import { useArkOnchainAddress } from '@/hooks/useArkBoard'
import {
  hasLiveBoardPayjoin,
  useArkBoardPayjoin
} from '@/hooks/useArkBoardPayjoin'
import { usePayjoinReceiver } from '@/hooks/usePayjoinReceiver'
import { t } from '@/locales'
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

const LEGACY_BOARD = {
  expiryHeight: 900_000,
  keypairIndex: 3,
  serverId: 'second'
} as const

function mockReceiver(receiver: Partial<Receiver>) {
  usePayjoinReceiverMock.mockReturnValue({
    canContribute: false,
    canUsePayjoin: true,
    lastPolledAt: null,
    negotiating: false,
    payjoinUri: undefined,
    restartSession: jest.fn(),
    session: null,
    startError: undefined,
    starting: false,
    statusLabelKey: null,
    ...receiver
  })
}

function mockAddress(query: {
  data?: string
  error?: Error
  isFetching?: boolean
}) {
  useArkOnchainAddressMock.mockReturnValue({
    data: query.data,
    error: query.error ?? null,
    isFetching: query.isFetching ?? false,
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
    expect(toast.info).toHaveBeenCalledWith(t('ark.board.payjoinFallback'))
  })

  it('tells an undelivered board apart from an error', async () => {
    mockReceiver({
      session: {
        error: 'board payjoin proposal may not have reached the sender',
        id: 'pj1',
        status: 'error',
        txid: 'txid-board'
      } as PayjoinSession
    })

    const { ref } = await renderBoardPayjoin(true)

    expect(ref.current).toMatchObject({
      completed: false,
      error: undefined,
      undelivered: true
    })
    expect(toast.info).toHaveBeenCalledWith(t('ark.board.payjoinUndelivered'))
  })

  it('keeps preparing while a registered board retries a failed post, then notifies on completion', async () => {
    const payjoinUri = 'bitcoin:tb1q?pj=https://payjo.in/mailbox'
    mockReceiver({
      payjoinUri,
      session: {
        error: 'directory unreachable',
        id: 'pj1',
        nativeState: 'handle',
        status: 'error',
        txid: 'txid-board'
      } as PayjoinSession
    })

    const { ref, select } = await renderBoardPayjoin(true)

    expect(ref.current).toMatchObject({
      completed: false,
      error: undefined,
      payjoinUri: undefined,
      statusLabelKey: 'ark.board.payjoinPreparing',
      undelivered: false
    })
    expect(toast.info).not.toHaveBeenCalled()

    mockReceiver({
      session: {
        id: 'pj1',
        status: 'completed',
        txid: 'txid-board'
      } as PayjoinSession
    })
    await select(true)

    expect(ref.current).toMatchObject({
      completed: true,
      undelivered: false
    })
    expect(toast.info).toHaveBeenCalledWith(
      t('ark.board.payjoinWaitingBroadcast')
    )
  })

  it('sends coins that skip the board to the boarding wallet', async () => {
    mockReceiver({
      session: {
        board: { serverId: 'second' },
        id: 'pj1',
        status: 'fallback'
      } as PayjoinSession
    })

    const { ref } = await renderBoardPayjoin(true)

    expect(ref.current).toMatchObject({
      guidanceKeys: {
        description: 'ark.board.payjoinDescription',
        fallback: 'ark.board.payjoinFallbackHint',
        undelivered: 'ark.board.payjoinUndeliveredHint'
      },
      paysBoardAddress: false
    })
  })

  it.each([
    ['live', { status: 'waiting' }],
    ['fallen back', { status: 'fallback' }],
    ['undelivered', { status: 'error', txid: 'txid-board' }]
  ])(
    'never names the boarding wallet as destination of a %s 0.3.x QR',
    async (_, outcome) => {
      mockReceiver({
        session: {
          board: LEGACY_BOARD,
          id: 'pj1',
          ...outcome
        } as PayjoinSession
      })

      const { ref } = await renderBoardPayjoin(true)

      expect(ref.current).toMatchObject({
        guidanceKeys: {
          description: 'ark.board.payjoinLegacyDescription',
          fallback: 'ark.board.payjoinLegacyFallbackHint',
          undelivered: 'ark.board.payjoinLegacyUndeliveredHint'
        },
        paysBoardAddress: true
      })
    }
  )

  it('takes the QR away once a sender answered it', async () => {
    const payjoinUri = 'bitcoin:tb1q?pj=https://payjo.in/mailbox'
    mockReceiver({
      payjoinUri,
      statusLabelKey: 'receive.payjoin.status.waiting'
    })
    const { ref, select } = await renderBoardPayjoin(true)
    expect(ref.current).toMatchObject({
      payjoinUri,
      statusLabelKey: 'ark.board.payjoinWaitingPayment'
    })

    mockReceiver({
      payjoinUri,
      statusLabelKey: 'receive.payjoin.status.receivedOriginal'
    })
    await select(true)
    expect(ref.current).toMatchObject({
      payjoinUri: undefined,
      statusLabelKey: 'ark.board.payjoinPreparing'
    })
  })

  it('keeps waiting on a QR saved with an earlier boarding address', async () => {
    const payjoinUri = 'bitcoin:tb1q?pj=https://payjo.in/mailbox'
    mockReceiver({
      payjoinUri,
      statusLabelKey: 'receive.payjoin.status.otherAddress'
    })
    const { ref } = await renderBoardPayjoin(true)
    expect(ref.current).toMatchObject({
      payjoinUri,
      statusLabelKey: 'ark.board.payjoinWaitingPayment'
    })
  })

  it('shows why the QR could not start, and asks a new address for the next one', async () => {
    mockReceiver({ startError: 'all relays failed' })
    const { ref } = await renderBoardPayjoin(true)
    expect(ref.current?.error).toBe('all relays failed')

    ref.current?.restart()
    expect(refetchAddress).toHaveBeenCalledTimes(1)
  })

  it('shows why the boarding wallet gave no address', async () => {
    mockAddress({ error: new Error('wallet closed') })
    const { ref } = await renderBoardPayjoin(true)
    expect(ref.current?.error).toBe('wallet closed')
  })

  it('is starting while the address or the mailbox is on its way', async () => {
    mockAddress({ data: BOARDING_WALLET_ADDRESS, isFetching: true })
    const { ref, select } = await renderBoardPayjoin(true)
    expect(ref.current?.starting).toBe(true)

    mockAddress({ data: BOARDING_WALLET_ADDRESS })
    mockReceiver({ starting: true })
    await select(true)
    expect(ref.current?.starting).toBe(true)

    mockReceiver({})
    await select(true)
    expect(ref.current?.starting).toBe(false)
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
