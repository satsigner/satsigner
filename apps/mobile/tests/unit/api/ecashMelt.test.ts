import {
  createBlindSignature,
  createRandomSecretKey,
  getPubKeyFromPrivKey,
  hashToCurve,
  HttpResponseError,
  MintOperationError,
  NetworkError,
  OutputData,
  pointFromHex
} from '@cashu/cashu-ts'
import { hex, utf8 } from '@scure/base'

import {
  checkMeltQuote,
  meltProofs,
  sendEcash,
  swapProofsForMelt
} from '@/api/ecash'
import type { EcashProof, MeltQuote } from '@/types/models/Ecash'

const mockSend = jest.fn()
const mockPrepareMelt = jest.fn()
const mockCompleteMelt = jest.fn()
const mockCheckMeltQuote = jest.fn()
const mockEnsureKeysetKeys = jest.fn()

jest.mock<typeof import('@cashu/cashu-ts')>('@cashu/cashu-ts', () => {
  const actual =
    jest.requireActual<typeof import('@cashu/cashu-ts')>('@cashu/cashu-ts')

  class MockMint {
    _mintUrl: string
    constructor(url: string) {
      this._mintUrl = url
    }
  }

  class MockWallet {
    mint: MockMint
    loadMint = jest.fn().mockResolvedValue(undefined)
    checkProofsStates = jest.fn((proofs: EcashProof[]) =>
      Promise.resolve(
        proofs.map(({ secret }) => ({
          state:
            actual.CheckStateEnum[
              secret === LOCKED_SECRET ? 'PENDING' : 'UNSPENT'
            ]
        }))
      )
    )
    send = mockSend
    prepareMelt = mockPrepareMelt
    completeMelt = mockCompleteMelt
    checkMeltQuoteBolt11 = mockCheckMeltQuote
    keyChain = { ensureKeysetKeys: mockEnsureKeysetKeys }

    constructor(mint: MockMint) {
      this.mint = mint
    }
  }

  return {
    ...actual,
    Mint: MockMint,
    Wallet: MockWallet,
    getEncodedTokenV3: () => 'cashuA',
    getEncodedTokenV4: () => 'cashuB'
  }
})

const MINT_URL = 'https://mint.example'
const LOCKED_SECRET = 'locked'

const QUOTE: MeltQuote = {
  amount: 90,
  expiry: 0,
  fee_reserve: 2,
  invoice: 'lnbc900n1invoice',
  mintUrl: MINT_URL,
  paid: false,
  quote: 'quote-1'
}

const INPUTS: EcashProof[] = [
  { C: 'c1', amount: 64, id: 'ks', mintUrl: MINT_URL, secret: 'in1' },
  { C: 'c2', amount: 32, id: 'ks', mintUrl: MINT_URL, secret: 'in2' }
]

const LOCKED_INPUT: EcashProof = {
  C: 'c3',
  amount: 16,
  id: 'ks',
  mintUrl: MINT_URL,
  secret: LOCKED_SECRET
}

const SWAPPED_KEEP = [{ C: 'k', amount: 4, id: 'ks', secret: 'keep1' }]
const SWAPPED_SEND = [
  { C: 's1', amount: 64, id: 'ks', secret: 'send1' },
  { C: 's2', amount: 28, id: 'ks', secret: 'send2' }
]

const STORED_KEEP = SWAPPED_KEEP.map((item) => ({ ...item, mintUrl: MINT_URL }))
const STORED_SEND = SWAPPED_SEND.map((item) => ({ ...item, mintUrl: MINT_URL }))

const CHANGE_AMOUNT = 1
const MINT_PRIVATE_KEY = createRandomSecretKey()
const KEYSET = {
  id: '009a1f293253e41e',
  keys: {
    [CHANGE_AMOUNT]: hex.encode(getPubKeyFromPrivKey(MINT_PRIVATE_KEY))
  }
}
const CHANGE_OUTPUT = OutputData.createSingleRandomData(0, KEYSET.id)
const UNUSED_CHANGE_OUTPUT = OutputData.createSingleRandomData(0, KEYSET.id)
const storeChangeOutputs = jest.fn()

function melt() {
  return meltProofs('acc', QUOTE, STORED_SEND, storeChangeOutputs)
}

function mintSignature(point: ReturnType<typeof pointFromHex>) {
  return createBlindSignature(
    point,
    MINT_PRIVATE_KEY,
    CHANGE_AMOUNT,
    KEYSET.id
  ).C_.toHex(true)
}

async function checkAfterRestart(C_: string) {
  await melt()
  const [[changeOutputs]] = storeChangeOutputs.mock.calls
  const stored = JSON.stringify(changeOutputs)
  mockCheckMeltQuote.mockResolvedValue({
    change: [{ C_, amount: CHANGE_AMOUNT, id: KEYSET.id }],
    state: 'PAID'
  })
  return checkMeltQuote('acc', MINT_URL, QUOTE.quote, JSON.parse(stored))
}

describe('swapProofsForMelt', () => {
  beforeEach(() => {
    mockSend.mockResolvedValue({ keep: SWAPPED_KEEP, send: SWAPPED_SEND })
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('swaps the proofs for the amount, the fee reserve and the input fees', async () => {
    const swapped = await swapProofsForMelt('acc', QUOTE, INPUTS)

    expect(mockSend).toHaveBeenCalledWith(92, INPUTS, { includeFees: true })
    expect(swapped).toStrictEqual({ keep: STORED_KEEP, send: STORED_SEND })
  })

  it('keeps the proofs that another payment still locks', async () => {
    const { keep } = await swapProofsForMelt('acc', QUOTE, [
      ...INPUTS,
      LOCKED_INPUT
    ])

    expect(mockSend).toHaveBeenCalledWith(92, INPUTS, { includeFees: true })
    expect(keep).toStrictEqual([...STORED_KEEP, LOCKED_INPUT])
  })
})

describe('meltProofs', () => {
  beforeEach(() => {
    mockPrepareMelt.mockResolvedValue({
      outputData: [CHANGE_OUTPUT, UNUSED_CHANGE_OUTPUT]
    })
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('returns the change after a paid melt', async () => {
    const change = [{ C: 'ch', amount: 1, id: 'ks', secret: 'change1' }]
    mockCompleteMelt.mockResolvedValue({
      change,
      quote: { payment_preimage: 'preimage', state: 'PAID' }
    })

    const result = await melt()

    expect(result).toStrictEqual({
      change: [{ ...change[0], mintUrl: MINT_URL }],
      status: 'paid'
    })
  })

  it.each(['PENDING', 'UNPAID'])(
    'returns the status when the mint reports the melt %s',
    async (state) => {
      mockCompleteMelt.mockResolvedValue({
        change: [],
        quote: { payment_preimage: null, state }
      })

      const result = await melt()

      expect(result).toStrictEqual({ status: state.toLowerCase() })
    }
  )

  it.each([
    ['says the quote is pending', new MintOperationError(20_005, 'pending')],
    ['answers with a server error', new HttpResponseError('timeout', 504)],
    ['answers with garbage', new HttpResponseError('bad response', 200)],
    ['cannot be reached', new NetworkError('Network request failed')],
    ['sends an unknown payment state', new Error('Invalid melt response')]
  ])('keeps the melt pending when the mint %s', async (_case, meltError) => {
    mockCompleteMelt.mockRejectedValue(meltError)

    await expect(melt()).resolves.toStrictEqual({ status: 'pending' })
  })

  it.each([
    new MintOperationError(20_004, 'Lightning payment failed'),
    new HttpResponseError('too many requests', 429)
  ])('fails the melt when the mint rejects it: $message', async (meltError) => {
    mockCompleteMelt.mockRejectedValue(meltError)

    await expect(melt()).rejects.toBe(meltError)
  })
})

describe('checkMeltQuote', () => {
  beforeEach(() => {
    mockPrepareMelt.mockResolvedValue({
      outputData: [CHANGE_OUTPUT, UNUSED_CHANGE_OUTPUT]
    })
    mockCompleteMelt.mockRejectedValue(new NetworkError('timeout'))
    mockEnsureKeysetKeys.mockResolvedValue(KEYSET)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('returns the change of a payment that settled late', async () => {
    const result = await checkAfterRestart(
      mintSignature(pointFromHex(CHANGE_OUTPUT.blindedMessage.B_))
    )

    expect(result).toMatchObject({
      change: [
        {
          C: mintSignature(hashToCurve(CHANGE_OUTPUT.secret)),
          amount: CHANGE_AMOUNT,
          id: KEYSET.id,
          mintUrl: MINT_URL,
          secret: utf8.encode(CHANGE_OUTPUT.secret)
        }
      ],
      status: 'paid'
    })
  })

  it('settles the payment when its change cannot be read', async () => {
    await expect(checkAfterRestart('garbage')).resolves.toStrictEqual({
      change: [],
      status: 'paid'
    })
  })

  it('settles a payment whose change outputs were never stored', async () => {
    mockCheckMeltQuote.mockResolvedValue({
      change: [{ C_: 'c', amount: CHANGE_AMOUNT, id: KEYSET.id }],
      state: 'PAID'
    })

    await expect(
      checkMeltQuote('acc', MINT_URL, QUOTE.quote, [])
    ).resolves.toStrictEqual({ change: [], status: 'paid' })
  })

  it('returns the status of a payment still in flight', async () => {
    mockCheckMeltQuote.mockResolvedValue({ state: 'PENDING' })

    await expect(
      checkMeltQuote('acc', MINT_URL, QUOTE.quote, [])
    ).resolves.toStrictEqual({ status: 'pending' })
  })
})

describe('sendEcash', () => {
  it('keeps the proofs that a payment still locks', async () => {
    mockSend.mockResolvedValue({ keep: SWAPPED_KEEP, send: SWAPPED_SEND })

    const { keep } = await sendEcash('acc', MINT_URL, 90, [
      ...INPUTS,
      LOCKED_INPUT
    ])

    expect(keep).toStrictEqual([...STORED_KEEP, LOCKED_INPUT])
  })
})
