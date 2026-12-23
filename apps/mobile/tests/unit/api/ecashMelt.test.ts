import {
  HttpResponseError,
  MintOperationError,
  NetworkError
} from '@cashu/cashu-ts'

import { EcashMeltFailedError, meltProofs, sendEcash } from '@/api/ecash'
import type { EcashProof, MeltQuote } from '@/types/models/Ecash'

const mockSend = jest.fn()
const mockMeltProofs = jest.fn()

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
    meltProofs = mockMeltProofs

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

describe('meltProofs', () => {
  beforeEach(() => {
    mockSend.mockResolvedValue({ keep: SWAPPED_KEEP, send: SWAPPED_SEND })
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('returns the swapped keep proofs and the change after a paid melt', async () => {
    const change = [{ C: 'ch', amount: 1, id: 'ks', secret: 'change1' }]
    mockMeltProofs.mockResolvedValue({
      change,
      quote: { payment_preimage: 'preimage', state: 'PAID' }
    })

    const result = await meltProofs('acc', MINT_URL, QUOTE, INPUTS)

    expect(result).toStrictEqual({
      change: [{ ...change[0], mintUrl: MINT_URL }],
      keep: [{ ...SWAPPED_KEEP[0], mintUrl: MINT_URL }],
      preimage: 'preimage',
      status: 'paid'
    })
  })

  it.each(['PENDING', 'UNPAID'])(
    'hands back the send proofs when the mint reports the melt %s',
    async (state) => {
      mockMeltProofs.mockResolvedValue({
        change: [],
        quote: { payment_preimage: null, state }
      })

      const result = await meltProofs('acc', MINT_URL, QUOTE, INPUTS)

      expect(result).toStrictEqual({
        keep: [{ ...SWAPPED_KEEP[0], mintUrl: MINT_URL }],
        send: SWAPPED_SEND.map((proof) => ({ ...proof, mintUrl: MINT_URL })),
        status: state.toLowerCase()
      })
    }
  )

  it.each([
    ['says the quote is pending', new MintOperationError(20_005, 'pending')],
    ['answers with a server error', new HttpResponseError('timeout', 504)],
    ['cannot be reached', new NetworkError('Network request failed')]
  ])('keeps the melt pending when the mint %s', async (_case, meltError) => {
    mockMeltProofs.mockRejectedValue(meltError)

    const result = await meltProofs('acc', MINT_URL, QUOTE, INPUTS)

    expect(result).toStrictEqual({
      keep: [{ ...SWAPPED_KEEP[0], mintUrl: MINT_URL }],
      send: SWAPPED_SEND.map((proof) => ({ ...proof, mintUrl: MINT_URL })),
      status: 'pending'
    })
  })

  it.each([
    new MintOperationError(20_004, 'Lightning payment failed'),
    new HttpResponseError('too many requests', 429)
  ])('fails the melt when the mint rejects it: $message', async (meltError) => {
    mockMeltProofs.mockRejectedValue(meltError)

    await expect(
      meltProofs('acc', MINT_URL, QUOTE, INPUTS)
    ).rejects.toMatchObject({ cause: meltError })
  })

  it('hands back the swapped proofs when the melt fails after the swap', async () => {
    const meltError = new Error('Lightning payment failed')
    mockMeltProofs.mockRejectedValue(meltError)

    const error = await meltProofs('acc', MINT_URL, QUOTE, INPUTS).catch(
      (error: unknown) => error
    )

    expect(error).toBeInstanceOf(EcashMeltFailedError)
    expect(error).toMatchObject({
      cause: meltError,
      keep: [{ ...SWAPPED_KEEP[0], mintUrl: MINT_URL }],
      message: 'Lightning payment failed',
      send: SWAPPED_SEND.map((proof) => ({ ...proof, mintUrl: MINT_URL }))
    })
  })

  it('keeps the proofs that another payment still locks', async () => {
    mockMeltProofs.mockResolvedValue({
      change: [],
      quote: { payment_preimage: null, state: 'PAID' }
    })

    const { keep } = await meltProofs('acc', MINT_URL, QUOTE, [
      ...INPUTS,
      LOCKED_INPUT
    ])

    expect(keep).toStrictEqual([
      { ...SWAPPED_KEEP[0], mintUrl: MINT_URL },
      LOCKED_INPUT
    ])
  })

  it('does not wrap a failure before the swap', async () => {
    const swapError = new Error('mint offline')
    mockSend.mockRejectedValue(swapError)

    await expect(meltProofs('acc', MINT_URL, QUOTE, INPUTS)).rejects.toBe(
      swapError
    )
    expect(mockMeltProofs).not.toHaveBeenCalled()
  })
})

describe('sendEcash', () => {
  it('keeps the proofs that a payment still locks', async () => {
    mockSend.mockResolvedValue({ keep: SWAPPED_KEEP, send: SWAPPED_SEND })

    const { keep } = await sendEcash('acc', MINT_URL, 90, [
      ...INPUTS,
      LOCKED_INPUT
    ])

    expect(keep).toStrictEqual([
      { ...SWAPPED_KEEP[0], mintUrl: MINT_URL },
      LOCKED_INPUT
    ])
  })
})
