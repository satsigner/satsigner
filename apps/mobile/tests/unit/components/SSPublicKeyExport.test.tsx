import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import SSButton from '@/components/SSButton'
import SSKeyExport from '@/components/SSKeyExport'
import SSPublicKeyExport from '@/components/SSPublicKeyExport'
import { required } from '@/tests/utils/required'

jest.mock<Record<string, unknown>>('react-native-worklets', () => ({}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => ({
  createAnimatedComponent: (component: unknown) => component
}))
jest.mock<Record<string, unknown>>('@/components/SSKeyExport', () => ({
  __esModule: true,
  default: ({ children }: { children: unknown }) => children
}))

// Account 0 of the BIP84 test vectors, in both formats.
const XPUB =
  'xpub6CatWdiZiodmUeTDp8LT5or8nmbKNcuyvz7WyksVFkKB4RHwCD3XyuvPEbvqAQY3rAPshWcMLoP2fMFMKHPJ4ZeZXYVUhLv1VMrjPC7PW6V'
const ZPUB =
  'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs'

function renderExport() {
  const onDownload = jest.fn()
  const rendered: { tree: ReactTestRenderer | null } = { tree: null }
  act(() => {
    rendered.tree = create(
      createElement(SSPublicKeyExport, {
        formats: ['xpub', 'zpub'],
        isLoading: false,
        network: 'bitcoin',
        onCancel: jest.fn(),
        onDownload,
        publicKey: ZPUB
      })
    )
  })
  return { onDownload, root: required(rendered.tree).root }
}

describe('public key export', () => {
  it('starts with the plain xpub', () => {
    const { root } = renderExport()

    expect(root.findByType(SSKeyExport).props.content).toBe(XPUB)
  })

  it('shows and downloads the key in the chosen format', () => {
    const { onDownload, root } = renderExport()

    act(() => root.findAllByType(SSButton)[1].props.onPress())
    act(() => root.findByType(SSKeyExport).props.onDownload())

    expect(root.findByType(SSKeyExport).props.content).toBe(ZPUB)
    expect(onDownload).toHaveBeenCalledWith(ZPUB, 'zpub')
  })
})
