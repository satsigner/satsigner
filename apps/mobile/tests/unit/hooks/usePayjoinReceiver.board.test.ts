import { createElement } from 'react'
import { __resetPayjoinMock } from 'react-native-payjoin'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { createReceivePayjoinSession, pollReceiverSession } from '@/api/payjoin'
import {
  ARK_BOARD_COSIGN_SESSION_EXPIRED,
  ARK_BOARD_COSIGN_SESSION_WINDOW_MS
} from '@/constants/ark'
import { usePayjoinReceiver } from '@/hooks/usePayjoinReceiver'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'

jest.mock<typeof import('@/api/ark')>('@/api/ark', () => ({
  boardArkPsbt: jest.fn()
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

const createReceivePayjoinSessionMock = jest.mocked(createReceivePayjoinSession)
const pollReceiverSessionMock = jest.mocked(pollReceiverSession)

const BOARD_ADDRESS = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'
const MAILBOX_EXPIRED_ERROR = 'Session expired at 1700000000'
const MAX_SETTLE_ROUNDS = 20
const SHORT_SESSION_MS = 30_000

type ReceiverParams = Parameters<typeof usePayjoinReceiver>[0]
type Receiver = ReturnType<typeof usePayjoinReceiver>

const BOARD_SESSION = {
  ephemeralServerPubkey: `03${'22'.repeat(32)}`,
  expiresAt: Date.now() + ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
  serverPubNonce: '33'.repeat(66)
}
const BOARD_DESTINATION = {
  expiryHeight: 900_000,
  serverId: 'second',
  session: BOARD_SESSION,
  userPubkey: `02${'11'.repeat(32)}`
} satisfies ReceiverParams['board']

const boardParams: ReceiverParams = {
  accountId: 'ark1',
  address: BOARD_ADDRESS,
  board: BOARD_DESTINATION,
  ttlMs: ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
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
  })

  afterEach(async () => {
    await act(async () => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
  })

  it('ends an expired board mailbox as expired instead of minting a new one', async () => {
    pollReceiverSessionMock.mockImplementation(({ session }) =>
      Promise.resolve({
        session: { ...session, error: MAILBOX_EXPIRED_ERROR, status: 'error' }
      })
    )

    const receiver = await renderReceiver(boardParams)
    await settleUntil(() => receiver.current?.session?.status === 'expired')

    expect(receiver.current?.session).toMatchObject({
      nativeState: undefined,
      status: 'expired'
    })
    expect(receiver.current?.payjoinUri).toBeUndefined()
    expect(createReceivePayjoinSessionMock).toHaveBeenCalledTimes(1)
  })

  it('reports a start refused because the cosign session closes too soon', async () => {
    const receiver = await renderReceiver({
      ...boardParams,
      board: {
        ...BOARD_DESTINATION,
        session: { ...BOARD_SESSION, expiresAt: Date.now() + SHORT_SESSION_MS }
      }
    })
    await settleUntil(() => receiver.current?.startError !== undefined)

    expect(receiver.current?.startError).toBe(ARK_BOARD_COSIGN_SESSION_EXPIRED)
    expect(receiver.current?.session).toBeNull()
  })
})
