import * as bitcoinjs from 'bitcoinjs-lib'
import { __resetPayjoinMock, createSenderSession } from 'react-native-payjoin'

import { boardArkPsbt } from '@/api/ark'
import {
  createReceivePayjoinSession,
  finalizeBoardReceiverPayjoin,
  pollReceiverSession
} from '@/api/payjoin'
import type { FetchLike } from '@/api/payjoin'
import * as payjoinNative from '@/api/payjoinNative'
import {
  ARK_BOARD_COSIGN_SESSION_EXPIRED,
  ARK_BOARD_COSIGN_SESSION_WINDOW_MS
} from '@/constants/ark'
import {
  getPayjoinDeps,
  usePayjoinSessionsStore
} from '@/store/payjoinSessions'
import type {
  PayjoinBoardDestination,
  PayjoinWalletCallbacks
} from '@/types/payjoin'
import { resolveReceiverPollMode } from '@/utils/payjoinReceiverPoll'

jest.mock<typeof import('@/api/ark')>('@/api/ark', () => ({
  boardArkPsbt: jest.fn()
}))

const boardArkPsbtMock = jest.mocked(boardArkPsbt)

const BOARD_ADDRESS = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'
const BOARD_SESSION = {
  ephemeralServerPubkey: `03${'22'.repeat(32)}`,
  expiresAt: Date.now() + ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
  serverPubNonce: '33'.repeat(66)
}
const BOARD_DESTINATION = {
  expiryHeight: 900_000,
  serverId: 'second' as const,
  session: BOARD_SESSION,
  userPubkey: `02${'11'.repeat(32)}`
}
const LONG_TTL_MS = 30 * 60 * 1000
const SESSION_LEFT_MS = 60 * 1000
const PENDING_BOARD = {
  amountSats: 50_000,
  txid: 'txid-board',
  vtxoId: 'vtxo-board'
}

const TXID_A = 'aa'.repeat(32)
const boardScript = Buffer.from(`0014${'22'.repeat(20)}`, 'hex')
const changeScript = Buffer.from(`0014${'33'.repeat(20)}`, 'hex')

function buildOriginalPsbt(boardSats = 50_000): string {
  const psbt = new bitcoinjs.Psbt({ network: bitcoinjs.networks.testnet })
  psbt.addInput({
    hash: TXID_A,
    index: 0,
    sequence: 0xff_ff_ff_fd,
    witnessUtxo: {
      script: Buffer.from(`0014${'11'.repeat(20)}`, 'hex'),
      value: 100_000n
    }
  })
  psbt.addOutput({ script: boardScript, value: BigInt(boardSats) })
  psbt.addOutput({ script: changeScript, value: 49_000n })
  return psbt.toBase64()
}

function failingOnceFetch(calls: string[]): FetchLike {
  return (url) => {
    calls.push(url)
    if (calls.length === 1) {
      return Promise.reject(new Error('directory unreachable'))
    }
    return Promise.resolve({ body: '', bytes: new Uint8Array(), status: 200 })
  }
}

const callbacks: PayjoinWalletCallbacks = {
  hasSeenInput: () => false,
  isScriptOwned: () => false,
  listCandidateOutpoints: () => [],
  markInputSeen: () => undefined,
  signPsbt: (psbt) => psbt
}

function trackingFetch(calls: string[]): FetchLike {
  return (url) => {
    calls.push(url)
    return Promise.resolve({ body: '', bytes: new Uint8Array(), status: 200 })
  }
}

async function createBoardSessionWithOriginal(
  board: PayjoinBoardDestination = BOARD_DESTINATION
) {
  const session = await createReceivePayjoinSession({
    accountId: 'ark1',
    address: BOARD_ADDRESS,
    board,
    deps: getPayjoinDeps(),
    network: 'signet'
  })
  // A sender posting into the mailbox is what delivers the original PSBT.
  await createSenderSession({
    disableOutputSubstitution: true,
    originalPsbtBase64: buildOriginalPsbt(),
    pjUri: session.uri
  })
  const polled = await pollReceiverSession({
    callbacks,
    deps: getPayjoinDeps(),
    fetchImpl: trackingFetch([]),
    session
  })
  return polled.session
}

describe('payjoin ark boarding (zero-input receiver)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    __resetPayjoinMock()
    usePayjoinSessionsStore.getState().clearAll()
    boardArkPsbtMock.mockResolvedValue(PENDING_BOARD)
  })

  it('stores the board destination on the session', async () => {
    const session = await createReceivePayjoinSession({
      accountId: 'ark1',
      address: BOARD_ADDRESS,
      board: BOARD_DESTINATION,
      deps: getPayjoinDeps(),
      network: 'signet'
    })
    expect(session.status).toBe('ready')
    expect(session.board).toStrictEqual(BOARD_DESTINATION)
    const persisted = usePayjoinSessionsStore
      .getState()
      .getActiveReceiverSession('ark1')
    expect(persisted?.board).toStrictEqual(BOARD_DESTINATION)
  })

  it('closes the mailbox when the board cosign session closes', async () => {
    const now = Date.now()
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now)
    try {
      const session = await createReceivePayjoinSession({
        accountId: 'ark1',
        address: BOARD_ADDRESS,
        board: {
          ...BOARD_DESTINATION,
          session: { ...BOARD_SESSION, expiresAt: now + SESSION_LEFT_MS }
        },
        deps: getPayjoinDeps(),
        network: 'signet',
        ttlMs: LONG_TTL_MS
      })
      expect(session.expiresAt).toBe(now + SESSION_LEFT_MS)
    } finally {
      clock.mockRestore()
    }
  })

  it('keeps the requested mailbox lifetime for a board without a cosign session', async () => {
    const before = Date.now()
    const session = await createReceivePayjoinSession({
      accountId: 'ark1',
      address: BOARD_ADDRESS,
      board: {
        expiryHeight: 900_000,
        serverId: 'second',
        userPubkey: BOARD_DESTINATION.userPubkey
      },
      deps: getPayjoinDeps(),
      network: 'signet',
      ttlMs: LONG_TTL_MS
    })
    expect(session.expiresAt).toBeGreaterThanOrEqual(before + LONG_TTL_MS)
  })

  it('refuses a mailbox for a board whose cosign session closed without trying relays', async () => {
    const fetchKeys = jest.spyOn(payjoinNative, 'fetchOhttpKeys')
    try {
      await expect(
        createReceivePayjoinSession({
          accountId: 'ark1',
          address: BOARD_ADDRESS,
          board: {
            ...BOARD_DESTINATION,
            session: { ...BOARD_SESSION, expiresAt: Date.now() - 1 }
          },
          deps: getPayjoinDeps(),
          network: 'signet'
        })
      ).rejects.toThrow(ARK_BOARD_COSIGN_SESSION_EXPIRED)
      expect(fetchKeys).not.toHaveBeenCalled()
      expect(
        usePayjoinSessionsStore.getState().getActiveReceiverSession('ark1')
      ).toBeUndefined()
    } finally {
      fetchKeys.mockRestore()
    }
  })

  it('stops trying relays if the cosign session closes during OHTTP key fetch', async () => {
    const now = Date.now()
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now)
    const fetchKeys = jest
      .spyOn(payjoinNative, 'fetchOhttpKeys')
      .mockImplementation(() => {
        clock.mockReturnValue(now + LONG_TTL_MS)
        return Promise.resolve()
      })
    try {
      await expect(
        createReceivePayjoinSession({
          accountId: 'ark1',
          address: BOARD_ADDRESS,
          board: {
            ...BOARD_DESTINATION,
            session: { ...BOARD_SESSION, expiresAt: now + SESSION_LEFT_MS }
          },
          deps: getPayjoinDeps(),
          network: 'signet',
          ttlMs: LONG_TTL_MS
        })
      ).rejects.toThrow(ARK_BOARD_COSIGN_SESSION_EXPIRED)
      expect(fetchKeys).toHaveBeenCalledTimes(1)
    } finally {
      fetchKeys.mockRestore()
      clock.mockRestore()
    }
  })

  it('refuses a mailbox shorter than the native floor allows', async () => {
    const createNative = jest.spyOn(payjoinNative, 'createReceiverSession')
    await expect(
      createReceivePayjoinSession({
        accountId: 'ark1',
        address: BOARD_ADDRESS,
        board: {
          ...BOARD_DESTINATION,
          session: {
            ...BOARD_SESSION,
            expiresAt: Date.now() + SESSION_LEFT_MS / 2
          }
        },
        deps: getPayjoinDeps(),
        network: 'signet'
      })
    ).rejects.toThrow(ARK_BOARD_COSIGN_SESSION_EXPIRED)
    expect(createNative).not.toHaveBeenCalled()
    createNative.mockRestore()
  })

  it('keeps a mailbox made just before the cosign session closed, as expired', async () => {
    const now = Date.now()
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now)
    const realCreate = payjoinNative.createReceiverSession
    const createNative = jest.spyOn(payjoinNative, 'createReceiverSession')
    createNative.mockImplementation((init) => {
      clock.mockReturnValue(now + LONG_TTL_MS)
      return realCreate(init)
    })
    try {
      const session = await createReceivePayjoinSession({
        accountId: 'ark1',
        address: BOARD_ADDRESS,
        board: {
          ...BOARD_DESTINATION,
          session: { ...BOARD_SESSION, expiresAt: now + SESSION_LEFT_MS }
        },
        deps: getPayjoinDeps(),
        network: 'signet',
        ttlMs: LONG_TTL_MS
      })
      expect(session.nativeState).toBeDefined()
      expect(session.status).toBe('expired')
      expect(session.expiresAt).toBe(now + LONG_TTL_MS)
      expect(
        usePayjoinSessionsStore.getState().getActiveReceiverSession('ark1')
      ).toBeUndefined()
    } finally {
      createNative.mockRestore()
      clock.mockRestore()
    }
  })

  it('cosigns the board before posting the proposal to the directory', async () => {
    const session = await createBoardSessionWithOriginal()
    expect(session.status).toBe('proposal_received')

    const order: string[] = []
    boardArkPsbtMock.mockImplementation(() => {
      order.push('boardPsbt')
      return Promise.resolve(PENDING_BOARD)
    })

    const finalized = await finalizeBoardReceiverPayjoin({
      deps: getPayjoinDeps(),
      fetchImpl: (url) => {
        order.push(`post:${url}`)
        return Promise.resolve({
          body: '',
          bytes: new Uint8Array(),
          status: 200
        })
      },
      session
    })

    expect(finalized.status).toBe('completed')
    expect(finalized.txid).toBe(PENDING_BOARD.txid)
    expect(finalized.error).toBeUndefined()
    expect(finalized.nativeState).toBeUndefined()
    expect(boardArkPsbtMock).toHaveBeenCalledWith(
      BOARD_DESTINATION.serverId,
      'ark1',
      finalized.proposalPsbtBase64,
      { ...BOARD_DESTINATION, address: BOARD_ADDRESS }
    )
    expect(order[0]).toBe('boardPsbt')
    expect(order[1]).toMatch(/^post:/)
  })

  it('cosigns a session saved with a keypair index', async () => {
    const legacyBoard = {
      expiryHeight: 900_000,
      keypairIndex: 3,
      serverId: 'second' as const
    }
    const session = await createBoardSessionWithOriginal(legacyBoard)

    const finalized = await finalizeBoardReceiverPayjoin({
      deps: getPayjoinDeps(),
      fetchImpl: trackingFetch([]),
      session
    })

    expect(finalized.status).toBe('completed')
    expect(boardArkPsbtMock).toHaveBeenCalledWith(
      legacyBoard.serverId,
      'ark1',
      finalized.proposalPsbtBase64,
      { ...legacyBoard, address: BOARD_ADDRESS }
    )
  })

  it('ends the session when the board cosign fails and never retries the cosign', async () => {
    const session = await createBoardSessionWithOriginal()
    boardArkPsbtMock.mockRejectedValue(new Error('server rejected board'))
    const postCalls: string[] = []

    const failed = await finalizeBoardReceiverPayjoin({
      deps: getPayjoinDeps(),
      fetchImpl: trackingFetch(postCalls),
      session
    })

    expect(failed.status).toBe('error')
    expect(failed.error).toBe('board cosign failed: server rejected board')
    expect(failed.nativeState).toBeUndefined()
    expect(failed.txid).toBeUndefined()
    expect(postCalls).toHaveLength(0)
    // No native handle left: the poll loop stops instead of re-finalizing.
    expect(
      resolveReceiverPollMode({ canUsePayjoin: true, session: failed })
    ).toStrictEqual({ kind: 'off' })

    const retried = await finalizeBoardReceiverPayjoin({
      deps: getPayjoinDeps(),
      fetchImpl: trackingFetch(postCalls),
      session: failed
    })
    expect(retried.status).toBe('error')
    expect(retried.error).toBe('missing proposal state')
    expect(boardArkPsbtMock).toHaveBeenCalledTimes(1)
    expect(postCalls).toHaveLength(0)
  })

  it('re-posts without a second cosign when the directory post fails', async () => {
    const session = await createBoardSessionWithOriginal()
    const postCalls: string[] = []
    const fetchImpl = failingOnceFetch(postCalls)

    const failed = await finalizeBoardReceiverPayjoin({
      deps: getPayjoinDeps(),
      fetchImpl,
      session
    })
    expect(failed.status).toBe('error')
    expect(failed.error).toBe('directory unreachable')
    expect(failed.txid).toBe(PENDING_BOARD.txid)
    expect(failed.nativeState).toBe(session.nativeState)
    expect(failed.proposalPsbtBase64).toBeDefined()
    expect(
      resolveReceiverPollMode({ canUsePayjoin: true, session: failed })
    ).toStrictEqual({ kind: 'retry_poll', sessionId: failed.id })

    const completed = await finalizeBoardReceiverPayjoin({
      deps: getPayjoinDeps(),
      fetchImpl,
      session: { ...failed, error: undefined, status: 'proposal_received' }
    })
    expect(completed.status).toBe('completed')
    expect(completed.txid).toBe(PENDING_BOARD.txid)
    expect(boardArkPsbtMock).toHaveBeenCalledTimes(1)
    expect(postCalls).toHaveLength(2)
  })

  it('refuses to post when a retry derives a proposal with a different txid', async () => {
    const session = await createBoardSessionWithOriginal()
    const postCalls: string[] = []

    const stopped = await finalizeBoardReceiverPayjoin({
      deps: getPayjoinDeps(),
      fetchImpl: trackingFetch(postCalls),
      session: {
        ...session,
        proposalPsbtBase64: buildOriginalPsbt(40_000),
        txid: PENDING_BOARD.txid
      }
    })

    expect(stopped.status).toBe('error')
    expect(stopped.error).toBe('board proposal txid changed on retry')
    expect(stopped.nativeState).toBeUndefined()
    expect(boardArkPsbtMock).not.toHaveBeenCalled()
    expect(postCalls).toHaveLength(0)
  })

  it('errors when the session has no board destination', async () => {
    const session = await createBoardSessionWithOriginal()
    const finalized = await finalizeBoardReceiverPayjoin({
      deps: getPayjoinDeps(),
      fetchImpl: trackingFetch([]),
      session: { ...session, board: undefined }
    })
    expect(finalized.status).toBe('error')
    expect(finalized.error).toBe('missing board destination')
    expect(boardArkPsbtMock).not.toHaveBeenCalled()
  })

  it('errors when finalize runs before a proposal arrives', async () => {
    const session = await createReceivePayjoinSession({
      accountId: 'ark1',
      address: BOARD_ADDRESS,
      board: BOARD_DESTINATION,
      deps: getPayjoinDeps(),
      network: 'signet'
    })
    const finalized = await finalizeBoardReceiverPayjoin({
      deps: getPayjoinDeps(),
      fetchImpl: trackingFetch([]),
      session
    })
    expect(finalized.status).toBe('error')
    expect(finalized.error).toBe('missing proposal state')
    expect(boardArkPsbtMock).not.toHaveBeenCalled()
  })
})
