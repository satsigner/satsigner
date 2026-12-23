import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import SSEcashMintSelector from '@/components/SSEcashMintSelector'

const FIRST_MINT = 'https://one.example.com'
const SECOND_MINT = 'https://two.example.com'

function renderSelectorText(privacyMode: boolean) {
  const rendered: { current: ReactTestRenderer | null } = { current: null }
  act(() => {
    rendered.current = create(
      createElement(SSEcashMintSelector, {
        mints: [FIRST_MINT, SECOND_MINT].map((url) => ({
          isConnected: true,
          keysets: [],
          url
        })),
        onSelect: jest.fn(),
        privacyMode,
        proofs: [
          {
            C: 'c1',
            amount: 64,
            id: 'keyset',
            mintUrl: FIRST_MINT,
            secret: 'a'
          },
          {
            C: 'c2',
            amount: 256,
            id: 'keyset',
            mintUrl: SECOND_MINT,
            secret: 'b'
          }
        ],
        selectedMint: null
      })
    )
  })
  return JSON.stringify(rendered.current?.toJSON())
}

describe('balances in the mint selector', () => {
  it('are shown per mint and in total', () => {
    const text = renderSelectorText(false)

    expect(text).toContain('64 sats')
    expect(text).toContain('256 sats')
    expect(text).toContain('320 sats')
  })

  it('are hidden in privacy mode', () => {
    const text = renderSelectorText(true)

    expect(text).toContain('•••• sats')
    expect(text).not.toMatch(/\d+ sats/)
  })
})
