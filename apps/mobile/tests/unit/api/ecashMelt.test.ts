import {
  HttpResponseError,
  MintOperationError,
  NetworkError
} from '@cashu/cashu-ts'

import { meltProofs, sendEcash, swapProofsForMelt } from '@/api/ecash'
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
  afterEach(() => {
    jest.clearAllMocks()
  })

  it('returns the change after a paid melt', async () => {
    const change = [{ C: 'ch', amount: 1, id: 'ks', secret: 'change1' }]
    mockMeltProofs.mockResolvedValue({
      change,
      quote: { payment_preimage: 'preimage', state: 'PAID' }
    })

    const result = await meltProofs('acc', QUOTE, STORED_SEND)

    expect(result).toStrictEqual({
      change: [{ ...change[0], mintUrl: MINT_URL }],
      status: 'paid'
    })
  })

  it.each(['PENDING', 'UNPAID'])(
    'returns the status when the mint reports the melt %s',
    async (state) => {
      mockMeltProofs.mockResolvedValue({
        change: [],
        quote: { payment_preimage: null, state }
      })

      const result = await meltProofs('acc', QUOTE, STORED_SEND)

      expect(result).toStrictEqual({ status: state.toLowerCase() })
    }
  )

  it.each([
    ['says the quote is pending', new MintOperationError(20_005, 'pending')],
    ['answers with a server error', new HttpResponseError('timeout', 504)],
    ['cannot be reached', new NetworkError('Network request failed')]
  ])('keeps the melt pending when the mint %s', async (_case, meltError) => {
    mockMeltProofs.mockRejectedValue(meltError)

    await expect(meltProofs('acc', QUOTE, STORED_SEND)).resolves.toStrictEqual({
      status: 'pending'
    })
  })

  it.each([
    new MintOperationError(20_004, 'Lightning payment failed'),
    new HttpResponseError('too many requests', 429)
  ])('fails the melt when the mint rejects it: $message', async (meltError) => {
    mockMeltProofs.mockRejectedValue(meltError)

    await expect(meltProofs('acc', QUOTE, STORED_SEND)).rejects.toBe(meltError)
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
