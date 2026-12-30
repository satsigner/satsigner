import * as bitcoinjs from 'bitcoinjs-lib'
import { __resetPayjoinMock, createSenderSession } from 'react-native-payjoin'

import { boardArkPsbt, getArkBoardFundingAddress } from '@/api/ark'
import {
  createReceivePayjoinSession,
  finalizeBoardReceiverPayjoin,
  pollBip77Send,
  pollReceiverSession,
  startBip77Send
} from '@/api/payjoin'
import type { FetchLike } from '@/api/payjoin'
import * as payjoinNative from '@/api/payjoinNative'
import { PAYJOIN_BOARD_UNDELIVERED_ERROR } from '@/constants/payjoin'
import {
  getPayjoinDeps,
  usePayjoinSessionsStore
} from '@/store/payjoinSessions'
import type { PayjoinSession, PayjoinWalletCallbacks } from '@/types/payjoin'
import { resolveReceiverPollMode } from '@/utils/payjoinReceiverPoll'
import { parsePayjoinUri } from '@/utils/payjoinUri'

jest.mock<typeof import('@/api/ark')>('@/api/ark', () => ({
  boardArkPsbt: jest.fn(),
  getArkBoardFundingAddress: jest.fn()
}))

const boardArkPsbtMock = jest.mocked(boardArkPsbt)
const getArkBoardFundingAddressMock = jest.mocked(getArkBoardFundingAddress)

const TESTNET = bitcoinjs.networks.testnet
const boardingWalletScript = Buffer.from(
  '5120f9308a019258c31049344f85f89d5229b531c845836f99b08601f113bce036f9',
  'hex'
)
const boardScript = Buffer.from(
  '512079be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
  'hex'
)
const changeScript = Buffer.from(`0014${'33'.repeat(20)}`, 'hex')
const BOARDING_WALLET_ADDRESS = bitcoinjs.address.toBech32(
  boardingWalletScript.subarray(2),
  1,
  TESTNET.bech32
)
const BOARD_FUNDING = {
  address: bitcoinjs.address.toBech32(
    boardScript.subarray(2),
    1,
    TESTNET.bech32
  ),
  expiryHeight: 900_000,
  session: {
    ephemeralServerPubkey: `03${'22'.repeat(32)}`,
    expiresAt: Date.now() + 60_000,
    serverPubNonce: '33'.repeat(66)
  },
  userPubkey: `02${'11'.repeat(32)}`
}
const PAYMENT_SATS = 50_000
const PENDING_BOARD = {
  amountSats: PAYMENT_SATS,
  txid: 'txid-board',
  vtxoId: 'vtxo-board'
}
const SENDER_OUTPOINT_TXID = 'aa'.repeat(32)

function buildOriginalPsbt(
  paymentSats = PAYMENT_SATS,
  paymentScript = boardingWalletScript
): string {
  const psbt = new bitcoinjs.Psbt({ network: TESTNET })
  psbt.addInput({
    hash: SENDER_OUTPOINT_TXID,
    index: 0,
    sequence: 0xff_ff_ff_fd,
    witnessUtxo: {
      script: Buffer.from(`0014${'11'.repeat(20)}`, 'hex'),
      value: 100_000n
    }
  })
  psbt.addOutput({ script: paymentScript, value: BigInt(paymentSats) })
  psbt.addOutput({ script: changeScript, value: 49_000n })
  return psbt.toBase64()
}

function outputsOf(psbtBase64: string | undefined) {
  return bitcoinjs.Psbt.fromBase64(psbtBase64 ?? '').txOutputs.map(
    (output) => ({
      script: Buffer.from(output.script).toString('hex'),
      value: Number(output.value)
    })
  )
}

function bodyText(body: Uint8Array | string | undefined): string {
  return typeof body === 'string'
    ? body
    : Buffer.from(body ?? []).toString('utf8')
}

function recordingFetch(posts: string[], failures = 0): FetchLike {
  return (_url, init) => {
    posts.push(bodyText(init?.body))
    if (posts.length <= failures) {
      return Promise.reject(new Error('directory unreachable'))
    }
    return Promise.resolve({ body: '', bytes: new Uint8Array(), status: 200 })
  }
}

const callbacks: PayjoinWalletCallbacks = {
  hasSeenInput: () => false,
  isScriptOwned: (scriptHex) => scriptHex === changeScript.toString('hex'),
  listCandidateOutpoints: () => [],
  markInputSeen: () => undefined,
  signPsbt: (psbt) => psbt
}

function createBoardSession() {
  return createReceivePayjoinSession({
    accountId: 'ark1',
    address: BOARDING_WALLET_ADDRESS,
    board: { serverId: 'second' },
    deps: getPayjoinDeps(),
    network: 'signet'
  })
}

async function pollOnce(session: PayjoinSession) {
  const polled = await pollReceiverSession({
    callbacks,
    deps: getPayjoinDeps(),
    fetchImpl: recordingFetch([]),
    session
  })
  return polled.session
}

async function createBoardSessionWithOriginal({
  senderForbidsSubstitution = false
} = {}) {
  const session = await createBoardSession()
  // A sender posting into the mailbox is what delivers the original PSBT.
  await createSenderSession({
    disableOutputSubstitution: senderForbidsSubstitution,
    originalPsbtBase64: buildOriginalPsbt(),
    pjUri: session.uri
  })
  return pollOnce(session)
}

function finalize(session: PayjoinSession, fetchImpl: FetchLike) {
  return finalizeBoardReceiverPayjoin({
    deps: getPayjoinDeps(),
    fetchImpl,
    network: 'signet',
    session
  })
}

describe('payjoin ark boarding', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    __resetPayjoinMock()
    usePayjoinSessionsStore.getState().clearAll()
    boardArkPsbtMock.mockResolvedValue(PENDING_BOARD)
    getArkBoardFundingAddressMock.mockResolvedValue(BOARD_FUNDING)
  })

  it('shares the boarding wallet address and asks for no board address yet', async () => {
    const session = await createBoardSession()

    expect(parsePayjoinUri(session.uri).params).toMatchObject({
      address: BOARDING_WALLET_ADDRESS,
      pjos: 0
    })
    expect(session.board).toStrictEqual({ serverId: 'second' })
    expect(getArkBoardFundingAddressMock).not.toHaveBeenCalled()
  })

  it('moves the payment to the board and cosigns it before answering the sender', async () => {
    const session = await createBoardSessionWithOriginal()
    const order: string[] = []
    boardArkPsbtMock.mockImplementation(() => {
      order.push('cosign')
      return Promise.resolve(PENDING_BOARD)
    })
    const posts: string[] = []
    const post = recordingFetch(posts)

    const finalized = await finalize(session, (url, init) => {
      order.push('post')
      return post(url, init)
    })

    expect(finalized).toMatchObject({
      error: undefined,
      nativeState: undefined,
      status: 'completed',
      txid: PENDING_BOARD.txid
    })
    expect(outputsOf(finalized.proposalPsbtBase64)).toStrictEqual([
      { script: boardScript.toString('hex'), value: PAYMENT_SATS },
      { script: changeScript.toString('hex'), value: 49_000 }
    ])
    expect(boardArkPsbtMock).toHaveBeenCalledWith(
      'second',
      'ark1',
      finalized.proposalPsbtBase64,
      BOARD_FUNDING
    )
    expect(order).toStrictEqual(['cosign', 'post'])
    expect(posts).toStrictEqual([finalized.proposalPsbtBase64])
  })

  it('boards a payment sent by Satsigner', async () => {
    const session = await createBoardSession()
    const send = {
      callbacks,
      deps: getPayjoinDeps(),
      fetchImpl: recordingFetch([]),
      outputScriptsHex: [
        boardingWalletScript.toString('hex'),
        changeScript.toString('hex')
      ],
      paymentAmountSats: PAYMENT_SATS
    }
    const started = await startBip77Send({
      ...send,
      accountId: 'btc1',
      originalPsbtBase64: buildOriginalPsbt(),
      payjoinUri: session.uri,
      quickPollMs: 0
    })
    if (started.kind !== 'waiting') {
      throw new Error(`expected waiting, got ${started.kind}`)
    }

    const boarded = await finalize(await pollOnce(session), recordingFetch([]))
    const answered = await pollBip77Send({ ...send, session: started.session })

    expect(answered).toMatchObject({
      kind: 'proposal',
      result: { psbtBase64: boarded.proposalPsbtBase64, usedPayjoin: true }
    })
  })

  it('answers with the original when the sender forbids moving the payment', async () => {
    const session = await createBoardSessionWithOriginal({
      senderForbidsSubstitution: true
    })
    const posts: string[] = []

    const finalized = await finalize(session, recordingFetch(posts))

    expect(finalized).toMatchObject({
      nativeState: undefined,
      status: 'fallback'
    })
    expect(posts).toStrictEqual([buildOriginalPsbt()])
    expect(boardArkPsbtMock).not.toHaveBeenCalled()
  })

  it('never moves a payment whose payee was verified by its address', async () => {
    const session = await createBoardSession()
    await startBip77Send({
      accountId: 'btc1',
      callbacks: { ...callbacks, payeeVerified: true },
      deps: getPayjoinDeps(),
      fetchImpl: recordingFetch([]),
      originalPsbtBase64: buildOriginalPsbt(),
      outputScriptsHex: [boardingWalletScript.toString('hex')],
      payjoinUri: session.uri,
      paymentAmountSats: PAYMENT_SATS,
      quickPollMs: 0
    })

    const finalized = await finalize(
      await pollOnce(session),
      recordingFetch([])
    )

    expect(finalized.status).toBe('fallback')
    expect(boardArkPsbtMock).not.toHaveBeenCalled()
  })

  it('finishes a QR saved by 0.3.x, which holds the board address itself', async () => {
    const { address, ...savedBoard } = BOARD_FUNDING
    const session = await createReceivePayjoinSession({
      accountId: 'ark1',
      address,
      board: { serverId: 'second', ...savedBoard },
      deps: getPayjoinDeps(),
      network: 'signet'
    })
    await createSenderSession({
      disableOutputSubstitution: true,
      originalPsbtBase64: buildOriginalPsbt(PAYMENT_SATS, boardScript),
      pjUri: session.uri
    })

    const finalized = await finalize(
      await pollOnce(session),
      recordingFetch([])
    )

    expect(finalized).toMatchObject({
      status: 'completed',
      txid: PENDING_BOARD.txid
    })
    expect(getArkBoardFundingAddressMock).not.toHaveBeenCalled()
    expect(boardArkPsbtMock).toHaveBeenCalledWith(
      'second',
      'ark1',
      finalized.proposalPsbtBase64,
      expect.objectContaining(BOARD_FUNDING)
    )
    // The board of the saved QR stays known, so its guidance stays right.
    expect(finalized.board).toMatchObject(savedBoard)
  })

  it('never prompts the sender to pay a refused 0.3.x QR', async () => {
    const { address, ...savedBoard } = BOARD_FUNDING
    const board = { serverId: 'second', ...savedBoard } as const
    const session = await createReceivePayjoinSession({
      accountId: 'ark1',
      address,
      board,
      deps: getPayjoinDeps(),
      network: 'signet'
    })
    await createSenderSession({
      disableOutputSubstitution: true,
      originalPsbtBase64: buildOriginalPsbt(PAYMENT_SATS, boardScript),
      pjUri: session.uri
    })
    boardArkPsbtMock.mockRejectedValue(new Error('server rejected board'))
    const posts: string[] = []

    const finalized = await finalize(
      await pollOnce(session),
      recordingFetch(posts)
    )

    expect(finalized).toMatchObject({
      board,
      nativeState: undefined,
      status: 'fallback'
    })
    expect(posts).toHaveLength(0)
  })

  it('answers with the original when the server refuses the board, and never retries', async () => {
    const session = await createBoardSessionWithOriginal()
    boardArkPsbtMock.mockRejectedValue(new Error('server rejected board'))
    const posts: string[] = []

    const finalized = await finalize(session, recordingFetch(posts))

    expect(finalized).toMatchObject({
      error: 'server rejected board',
      nativeState: undefined,
      status: 'fallback'
    })
    expect(posts).toStrictEqual([buildOriginalPsbt()])
    expect(
      resolveReceiverPollMode({ canUsePayjoin: true, session: finalized })
    ).toStrictEqual({ kind: 'off' })
  })

  it('answers with the original when the server makes no board address', async () => {
    const session = await createBoardSessionWithOriginal()
    getArkBoardFundingAddressMock.mockRejectedValue(new Error('server down'))
    const posts: string[] = []

    const finalized = await finalize(session, recordingFetch(posts))

    expect(finalized.status).toBe('fallback')
    expect(posts).toStrictEqual([buildOriginalPsbt()])
    expect(boardArkPsbtMock).not.toHaveBeenCalled()
  })

  it('still falls back when the answer cannot reach the sender', async () => {
    const session = await createBoardSessionWithOriginal()
    boardArkPsbtMock.mockRejectedValue(new Error('server rejected board'))

    const finalized = await finalize(session, recordingFetch([], 1))

    expect(finalized).toMatchObject({
      error: 'server rejected board',
      status: 'fallback'
    })
  })

  it('makes no board for a proposal that outlived its session', async () => {
    const session = await createBoardSessionWithOriginal()

    const finalized = await finalize(
      { ...session, expiresAt: Date.now() - 1 },
      recordingFetch([])
    )

    expect(finalized.status).toBe('fallback')
    expect(getArkBoardFundingAddressMock).not.toHaveBeenCalled()
    expect(boardArkPsbtMock).not.toHaveBeenCalled()
  })

  it('reports a proposal that does not pay this wallet instead of falling back', async () => {
    const session = await createBoardSessionWithOriginal()
    const nativeFinalize = jest
      .spyOn(payjoinNative, 'receiverFinalizeWithoutInputs')
      .mockRejectedValue(new Error('Protocol error: Missing payment.'))
    const posts: string[] = []

    await expect(finalize(session, recordingFetch(posts))).rejects.toThrow(
      'Missing payment.'
    )
    expect(posts).toHaveLength(0)
    nativeFinalize.mockRestore()
  })

  it('still falls back when finalize reports ReceiverPersistedError.Storage', async () => {
    const session = await createBoardSessionWithOriginal()
    const nativeFinalize = jest
      .spyOn(payjoinNative, 'receiverFinalizeWithoutInputs')
      .mockRejectedValue(new Error('ReceiverPersistedError.Storage'))
    const posts: string[] = []

    try {
      const finalized = await finalize(session, recordingFetch(posts))

      expect(finalized).toMatchObject({
        error: 'ReceiverPersistedError.Storage',
        nativeState: undefined,
        status: 'fallback'
      })
      expect(posts).toStrictEqual([buildOriginalPsbt()])
      expect(boardArkPsbtMock).not.toHaveBeenCalled()
    } finally {
      nativeFinalize.mockRestore()
    }
  })

  it('repeats a failed post with the same board and no second cosign', async () => {
    const session = await createBoardSessionWithOriginal()
    const posts: string[] = []
    const fetchImpl = recordingFetch(posts, 1)

    const failed = await finalize(session, fetchImpl)
    expect(failed).toMatchObject({
      board: { funding: BOARD_FUNDING, serverId: 'second' },
      error: 'directory unreachable',
      nativeState: session.nativeState,
      status: 'error',
      txid: PENDING_BOARD.txid
    })
    expect(
      resolveReceiverPollMode({ canUsePayjoin: true, session: failed })
    ).toStrictEqual({ kind: 'retry_poll', sessionId: failed.id })

    const completed = await finalize(
      { ...failed, error: undefined, status: 'proposal_received' },
      fetchImpl
    )
    expect(completed.status).toBe('completed')
    expect(completed.txid).toBe(PENDING_BOARD.txid)
    expect(posts).toStrictEqual([
      completed.proposalPsbtBase64,
      completed.proposalPsbtBase64
    ])
    expect(getArkBoardFundingAddressMock).toHaveBeenCalledTimes(1)
    expect(boardArkPsbtMock).toHaveBeenCalledTimes(1)
  })

  it('reports a registered board whose proposal can no longer be posted', async () => {
    const session = await createBoardSessionWithOriginal()
    const failed = await finalize(session, recordingFetch([], 1))
    const posts: string[] = []

    const ended = await finalize(
      { ...failed, expiresAt: Date.now() - 1 },
      recordingFetch(posts)
    )

    expect(ended).toMatchObject({
      error: PAYJOIN_BOARD_UNDELIVERED_ERROR,
      nativeState: undefined,
      status: 'error',
      txid: PENDING_BOARD.txid
    })
    expect(posts).toHaveLength(0)
    expect(boardArkPsbtMock).toHaveBeenCalledTimes(1)
  })

  it('posts nothing when a retry derives a proposal with a different txid', async () => {
    const session = await createBoardSessionWithOriginal()
    const posts: string[] = []

    const finalized = await finalize(
      {
        ...session,
        board: { funding: BOARD_FUNDING, serverId: 'second' },
        proposalPsbtBase64: buildOriginalPsbt(40_000),
        txid: PENDING_BOARD.txid
      },
      recordingFetch(posts)
    )

    expect(finalized).toMatchObject({
      error: PAYJOIN_BOARD_UNDELIVERED_ERROR,
      nativeState: undefined,
      status: 'error',
      txid: PENDING_BOARD.txid
    })
    expect(posts).toHaveLength(0)
    expect(boardArkPsbtMock).not.toHaveBeenCalled()
  })

  it('errors when the session has no board destination', async () => {
    const session = await createBoardSessionWithOriginal()

    const finalized = await finalize(
      { ...session, board: undefined },
      recordingFetch([])
    )

    expect(finalized).toMatchObject({
      error: 'missing board destination',
      status: 'error'
    })
    expect(boardArkPsbtMock).not.toHaveBeenCalled()
  })

  it('errors when finalize runs before a proposal arrives', async () => {
    const finalized = await finalize(
      await createBoardSession(),
      recordingFetch([])
    )

    expect(finalized).toMatchObject({
      error: 'missing proposal state',
      status: 'error'
    })
    expect(boardArkPsbtMock).not.toHaveBeenCalled()
  })
})
