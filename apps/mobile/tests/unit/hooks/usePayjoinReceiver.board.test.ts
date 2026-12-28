import { createElement } from 'react'
import { __resetPayjoinMock } from 'react-native-payjoin'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { createReceivePayjoinSession, pollReceiverSession } from '@/api/payjoin'
import { usePayjoinReceiver } from '@/hooks/usePayjoinReceiver'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'

jest.mock<typeof import('@/api/ark')>('@/api/ark', () => ({
  boardArkPsbt: jest.fn(),
  getArkBoardFundingAddress: jest.fn()
}))

jest.mock<typeof import('@/api/payjoin')>('@/api/payjoin', () => {
  const actual =
    jest.requireActual<typeof import('@/api/payjoin')>('@/api/payjoin')
  return {
    ...actual,
    createReceivePayjoinSession: jest.fn(actual.createReceivePayjoinSession),
    pollReceiverSession: jest.fn()
  }
})

const { createReceivePayjoinSession: createActualSession } =
  jest.requireActual<typeof import('@/api/payjoin')>('@/api/payjoin')
const createReceivePayjoinSessionMock = jest.mocked(createReceivePayjoinSession)
const pollReceiverSessionMock = jest.mocked(pollReceiverSession)

const MAILBOX_EXPIRED_ERROR = 'Session expired at 1700000000'
const MAX_SETTLE_ROUNDS = 20

type ReceiverParams = Parameters<typeof usePayjoinReceiver>[0]
type Receiver = ReturnType<typeof usePayjoinReceiver>

const boardParams: ReceiverParams = {
  accountId: 'ark1',
  address: 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',
  board: { serverId: 'second' },
  network: 'signet',
  utxos: []
}

const mounted: ReactTestRenderer[] = []

async function renderReceiver(params: ReceiverParams) {
  const ref: { current: Receiver | null } = { current: null }
  function Harness() {
    ref.current = usePayjoinReceiver(params)
    return null
  }
  await act(async () => {
    mounted.push(create(createElement(Harness)))
  })
  return ref
}

async function settleUntil(
  done: () => boolean,
  roundsLeft = MAX_SETTLE_ROUNDS
): Promise<void> {
  if (done() || roundsLeft === 0) {
    return
  }
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
  })
  return settleUntil(done, roundsLeft - 1)
}

describe('usePayjoinReceiver board mailbox', () => {
  beforeEach(() => {
    __resetPayjoinMock()
    usePayjoinSessionsStore.getState().clearAll()
    createReceivePayjoinSessionMock.mockClear()
    pollReceiverSessionMock.mockReset()
    pollReceiverSessionMock.mockImplementation(({ session }) =>
      Promise.resolve({ session: { ...session, status: 'waiting' } })
    )
    pollReceiverSessionMock.mockImplementationOnce(({ session }) =>
      Promise.resolve({
        session: { ...session, error: MAILBOX_EXPIRED_ERROR, status: 'error' }
      })
    )
  })

  afterEach(async () => {
    await act(async () => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
  })

  it('replaces an expired board mailbox with a new QR', async () => {
    const receiver = await renderReceiver(boardParams)
    await settleUntil(() => receiver.current?.session?.status === 'waiting')

    expect(createReceivePayjoinSessionMock).toHaveBeenCalledTimes(2)
    expect(createReceivePayjoinSessionMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        address: boardParams.address,
        board: boardParams.board,
        network: 'signet'
      })
    )
    expect(receiver.current?.payjoinUri).toContain('pj=')
    expect(receiver.current?.startError).toBeUndefined()
  })

  it('reports why an expired board mailbox could not be replaced', async () => {
    createReceivePayjoinSessionMock
      .mockImplementationOnce(createActualSession)
      .mockRejectedValueOnce(new Error('all relays failed'))
    const receiver = await renderReceiver(boardParams)
    await settleUntil(() => receiver.current?.startError !== undefined)

    expect(createReceivePayjoinSessionMock).toHaveBeenCalledTimes(2)
    expect(receiver.current?.startError).toBe('all relays failed')
    expect(receiver.current?.session).toBeNull()
  })
})
