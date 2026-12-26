import type { EcashProof, EcashTransaction } from '@/types/models/Ecash'
import {
  getPaidInvoice,
  listPendingMelts,
  toEcashMeltStatus
} from '@/utils/ecashMelt'

const MINT_URL = 'https://mint.example'

function proof(secret: string, amount: number): EcashProof {
  return { C: `c-${secret}`, amount, id: 'ks', mintUrl: MINT_URL, secret }
}

const SEND = proof('send', 60)

describe('toEcashMeltStatus', () => {
  it.each([
    ['PAID', 'paid'],
    ['PENDING', 'pending'],
    ['UNPAID', 'unpaid']
  ] as const)('maps %s to %s', (state, status) => {
    expect(toEcashMeltStatus(state)).toBe(status)
  })
})

describe('listPendingMelts', () => {
  function melt(overrides: Partial<EcashTransaction>): EcashTransaction {
    return {
      amount: 60,
      id: 'melt-1',
      mintUrl: MINT_URL,
      quoteId: 'quote-1',
      reservedProofs: [SEND],
      status: 'pending',
      timestamp: '2026-01-01T00:00:00.000Z',
      type: 'melt',
      ...overrides
    }
  }

  it('lists pending melts with their reserved proofs', () => {
    const pending = listPendingMelts({
      accounts: [{ id: 'acc' }],
      transactions: {
        acc: [
          melt({}),
          melt({ id: 'settled', status: 'settled' }),
          melt({ id: 'mint', type: 'mint' })
        ]
      }
    })

    expect(pending).toStrictEqual([
      {
        accountId: 'acc',
        changeOutputs: [],
        mintUrl: MINT_URL,
        quoteId: 'quote-1',
        reservedProofs: [SEND],
        transactionId: 'melt-1'
      }
    ])
  })

  it('lists a melt without reserved proofs with none', () => {
    const [pending] = listPendingMelts({
      accounts: [{ id: 'acc' }],
      transactions: { acc: [melt({ reservedProofs: undefined })] }
    })

    expect(pending.reservedProofs).toStrictEqual([])
  })
})

describe('getPaidInvoice', () => {
  it('gives the invoice a payment was made for', () => {
    expect(
      getPaidInvoice({ invoice: 'lnbc100n1invoice', quoteId: 'quote-1' })
    ).toBe('lnbc100n1invoice')
  })

  it('gives nothing when only the quote id was stored', () => {
    expect(
      getPaidInvoice({ invoice: 'quote-1', quoteId: 'quote-1' })
    ).toBeUndefined()
  })
})
