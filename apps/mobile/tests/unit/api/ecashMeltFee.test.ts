import { Wallet } from '@cashu/cashu-ts'

import { clearWalletCache, getMeltInputFee } from '@/api/ecash'
import type { EcashProof, MeltQuote } from '@/types/models/Ecash'

const FEE_PPK = 100
const KEYS = { 1: 'k', 16: 'k', 2: 'k', 32: 'k', 4: 'k', 64: 'k', 8: 'k' }

function mockFee(proofCount: number) {
  return Math.ceil((proofCount * FEE_PPK) / 1000)
}

const mockWallet = {
  getFeesForKeyset: mockFee,
  getFeesForProofs: (proofs: EcashProof[]) => mockFee(proofs.length),
  getKeyset: () => ({ id: 'ks', keys: KEYS }),
  loadMint: () => Promise.resolve(),
  selectProofsToSend: (proofs: EcashProof[], amount: number) => ({
    keep: [],
    send: proofs.filter((proof) => proof.amount >= amount).slice(0, 1)
  })
}

jest.mock<typeof import('@cashu/cashu-ts')>('@cashu/cashu-ts', () => ({
  ...jest.requireActual<typeof import('@cashu/cashu-ts')>('@cashu/cashu-ts'),
  Mint: jest.fn(),
  Wallet: jest.fn(() => mockWallet)
}))

const MINT_URL = 'https://mint.example'

function quote(amount: number, feeReserve: number): MeltQuote {
  return {
    amount,
    expiry: 0,
    fee_reserve: feeReserve,
    invoice: 'lnbc1invoice',
    mintUrl: MINT_URL,
    paid: false,
    quote: 'quote-1'
  }
}

function proofs(count: number, amount: number): EcashProof[] {
  return Array.from({ length: count }, (_, index) => ({
    C: `c${index}`,
    amount,
    id: 'ks',
    mintUrl: MINT_URL,
    secret: `secret-${index}`
  }))
}

describe('mint wallet cache', () => {
  beforeEach(() => {
    clearWalletCache()
    jest.mocked(Wallet).mockClear()
  })

  it('shares one wallet between two spellings of a mint URL', async () => {
    const otherSpelling = { ...quote(60, 4), mintUrl: 'https://Mint.example/' }

    await getMeltInputFee('acc', quote(60, 4), proofs(1, 128))
    await getMeltInputFee('acc', otherSpelling, proofs(1, 128))

    expect(Wallet).toHaveBeenCalledTimes(1)
  })

  it('keeps the wallets of two accounts apart', async () => {
    await getMeltInputFee('acc', quote(60, 4), proofs(1, 128))
    await getMeltInputFee('other', quote(60, 4), proofs(1, 128))

    expect(Wallet).toHaveBeenCalledTimes(2)
  })
})

describe('getMeltInputFee', () => {
  it('adds the fee of the swapped inputs to the fee of the melted proofs', async () => {
    const fee = await getMeltInputFee('acc', quote(60, 4), [
      ...proofs(3, 1),
      ...proofs(1, 128)
    ])

    expect(fee).toBe(2)
  })

  it('counts every proof when the mint cannot cover the quote', async () => {
    const fee = await getMeltInputFee('acc', quote(60, 4), proofs(21, 1))

    expect(fee).toBe(4)
  })

  it('counts the proofs that carry the fee itself', async () => {
    const TEN_PROOFS_OF_64 = 640
    const fee = await getMeltInputFee(
      'acc',
      quote(TEN_PROOFS_OF_64, 0),
      proofs(1, 1000)
    )

    expect(fee).toBe(3)
  })
})
