import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'
import { toast } from 'sonner-native'

import { connectToMint, createMintQuote } from '@/api/ecash'
import { useEcash } from '@/hooks/useEcash'
import { useEcashStore } from '@/store/ecash'

jest.mock<typeof import('@/api/ecash')>('@/api/ecash', () => ({
  ...jest.requireActual<typeof import('@/api/ecash')>('@/api/ecash'),
  connectToMint: jest.fn(),
  createMintQuote: jest.fn()
}))

const ACCOUNT_ID = 'acc-1'
const MINT_URL = 'https://unreachable.invalid'

const mountedRenderers: ReactTestRenderer[] = []

function renderUseEcash() {
  const result: { current: ReturnType<typeof useEcash> | null } = {
    current: null
  }
  function Harness() {
    result.current = useEcash()
    return null
  }
  act(() => {
    mountedRenderers.push(create(createElement(Harness)))
  })
  return result
}

describe('useEcash', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    const store = useEcashStore.getState()
    store.clearAllData()
    store.addAccount({
      createdAt: '2026-01-01T00:00:00.000Z',
      hasSeed: false,
      id: ACCOUNT_ID,
      name: 'Wallet'
    })
    store.setActiveAccountId(ACCOUNT_ID)
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mountedRenderers.splice(0)) {
        renderer.unmount()
      }
    })
  })

  describe('connectToMint', () => {
    it('tells the user when the mint cannot be reached', async () => {
      jest
        .mocked(connectToMint)
        .mockRejectedValue(new Error('Network request failed'))
      const result = renderUseEcash()

      await expect(result.current?.connectToMint(MINT_URL)).rejects.toThrow(
        'Network request failed'
      )

      expect(toast.error).toHaveBeenCalledWith(
        'Could not connect to the mint: Network request failed'
      )
      expect(toast.success).not.toHaveBeenCalled()
      expect(useEcashStore.getState().mints[ACCOUNT_ID] ?? []).toHaveLength(0)
    })

    it('adds a reachable mint without an error', async () => {
      jest.mocked(connectToMint).mockResolvedValue({
        balance: 0,
        isConnected: true,
        keysets: [],
        name: 'Mint',
        url: MINT_URL
      })
      const result = renderUseEcash()

      await act(async () => {
        await result.current?.connectToMint(MINT_URL)
      })

      expect(toast.error).not.toHaveBeenCalled()
      expect(
        useEcashStore.getState().mints[ACCOUNT_ID]?.map(({ url }) => url)
      ).toStrictEqual([MINT_URL])
    })

    it('does not add a mint twice when its URL ends with a slash', async () => {
      jest.mocked(connectToMint).mockImplementation((url) =>
        Promise.resolve({
          balance: 0,
          isConnected: true,
          keysets: [],
          name: 'Mint',
          url
        })
      )
      const result = renderUseEcash()

      await act(async () => {
        await result.current?.connectToMint(`${MINT_URL}/`)
      })
      await act(async () => {
        await result.current?.connectToMint(MINT_URL)
      })

      expect(
        useEcashStore.getState().mints[ACCOUNT_ID]?.map(({ url }) => url)
      ).toStrictEqual([MINT_URL])
    })

    it('finds the proofs of a removed mint again', async () => {
      jest.mocked(connectToMint).mockImplementation((url) =>
        Promise.resolve({
          balance: 0,
          isConnected: true,
          keysets: [],
          name: 'Mint',
          url
        })
      )
      useEcashStore.getState().addProofs(ACCOUNT_ID, [
        {
          C: 'c',
          amount: 8,
          id: 'keyset',
          mintUrl: `${MINT_URL}/`,
          secret: 'secret'
        }
      ])
      const result = renderUseEcash()

      await act(async () => {
        await result.current?.connectToMint(MINT_URL)
      })

      expect(
        useEcashStore.getState().mints[ACCOUNT_ID]?.map(({ url }) => url)
      ).toStrictEqual([`${MINT_URL}/`])
    })
  })

  describe('createMintQuote', () => {
    it('tells the user when the mint cannot create an invoice', async () => {
      jest
        .mocked(createMintQuote)
        .mockRejectedValue(new Error('Network request failed'))
      const result = renderUseEcash()

      await expect(
        result.current?.createMintQuote(MINT_URL, 100)
      ).rejects.toThrow('Network request failed')

      expect(toast.error).toHaveBeenCalledWith(
        'Could not create the invoice: Network request failed'
      )
      expect(
        useEcashStore.getState().transactions[ACCOUNT_ID] ?? []
      ).toHaveLength(0)
    })

    it('records the pending mint of an invoice it created', async () => {
      jest.mocked(createMintQuote).mockResolvedValue({
        expiry: 0,
        mintUrl: MINT_URL,
        paid: false,
        quote: 'quote-1',
        request: 'lnbc1'
      })
      const result = renderUseEcash()

      await act(async () => {
        await result.current?.createMintQuote(MINT_URL, 100)
      })

      expect(toast.error).not.toHaveBeenCalled()
      expect(
        useEcashStore.getState().transactions[ACCOUNT_ID]?.map(({ id }) => id)
      ).toStrictEqual(['quote-1'])
    })
  })

  describe('restoreFromBackup', () => {
    it('explains that text which is not JSON is not a backup', () => {
      const result = renderUseEcash()

      act(() => {
        result.current?.restoreFromBackup('abc')
      })

      expect(toast.error).toHaveBeenCalledWith(
        'Backup data is not a valid ecash backup'
      )
      expect(toast.success).not.toHaveBeenCalled()
    })
  })
})
