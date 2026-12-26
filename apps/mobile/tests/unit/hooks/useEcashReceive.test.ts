import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useEcashReceive } from '@/hooks/useEcashReceive'
import type { EcashTransaction } from '@/types/models/Ecash'

const MINT_URL = 'https://mint.example.com'
const QUOTE_ID = 'quote-1'

const mockCreateMintQuote = jest.fn()
const mockEcash: { transactions: Partial<EcashTransaction>[] } = {
  transactions: []
}

jest.mock<typeof import('expo-router')>('expo-router', () => ({
  useRouter: () => ({ dismissTo: jest.fn() })
}))
jest.mock<typeof import('@/hooks/useEcash')>('@/hooks/useEcash', () => ({
  useEcash: () => ({
    activeAccountId: 'account-1',
    checkTokenStatus: jest.fn(),
    connectToMint: jest.fn(),
    createMintQuote: mockCreateMintQuote,
    mints: [{ url: MINT_URL }],
    proofs: [],
    receiveEcash: jest.fn(),
    transactions: mockEcash.transactions
  })
}))

type HookResult = { current: ReturnType<typeof useEcashReceive> | null }

const mounted: { renderer: ReactTestRenderer | null } = { renderer: null }

function renderUseEcashReceive() {
  const result: HookResult = { current: null }
  function Harness() {
    result.current = useEcashReceive()
    return null
  }
  act(() => {
    mounted.renderer = create(createElement(Harness))
  })
  function rerender() {
    act(() => {
      mounted.renderer?.update(createElement(Harness))
    })
  }
  return { rerender, result }
}

async function createInvoice(result: HookResult, amount: string) {
  act(() => {
    result.current?.setAmount(amount)
  })
  await act(async () => {
    await result.current?.createInvoice()
  })
}

describe('useEcashReceive', () => {
  beforeEach(() => {
    mockEcash.transactions = []
    mockCreateMintQuote.mockReset().mockResolvedValue({
      expiry: 0,
      quote: QUOTE_ID,
      request: 'lnbc210n1invoice'
    })
  })

  afterEach(() => {
    act(() => {
      mounted.renderer?.unmount()
    })
    mounted.renderer = null
  })

  it('lets the form be edited before there is an invoice', () => {
    const { result } = renderUseEcashReceive()

    expect(result.current?.isInvoiceFormLocked).toBe(false)
  })

  it.each(['pending', 'completed'] as const)(
    'locks the form while the invoice is %s',
    async (status) => {
      mockEcash.transactions = [{ quoteId: QUOTE_ID, status }]
      const { result } = renderUseEcashReceive()

      await createInvoice(result, '210')

      expect(result.current?.mintQuote?.amountSats).toBe(210)
      expect(result.current?.isInvoiceFormLocked).toBe(true)
    }
  )

  it.each(['expired', 'failed'] as const)(
    'unlocks the form when the invoice is %s',
    async (status) => {
      const { rerender, result } = renderUseEcashReceive()
      await createInvoice(result, '210')

      mockEcash.transactions = [{ quoteId: QUOTE_ID, status }]
      rerender()

      expect(result.current?.isInvoiceFormLocked).toBe(false)
    }
  )
})
