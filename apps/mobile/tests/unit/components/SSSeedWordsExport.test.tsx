import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import SSButton from '@/components/SSButton'
import SSMnemonicGrid from '@/components/SSMnemonicGrid'
import SSPinAuth from '@/components/SSPinAuth'
import SSScreenCaptureGuard from '@/components/SSScreenCaptureGuard'
import SSSeedQR from '@/components/SSSeedQR'
import SSSeedWordsExport from '@/components/SSSeedWordsExport'
import { t } from '@/locales'
import type { SecretReveal } from '@/types/ui/secretReveal'

jest.mock<Record<string, unknown>>('expo-router', () => ({
  Stack: { Screen: () => null }
}))
jest.mock<Record<string, unknown>>('react-native-worklets', () => ({}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => ({
  createAnimatedComponent: (component: unknown) => component
}))
jest.mock<Record<string, unknown>>('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 })
}))
jest.mock<Record<string, unknown>>('@/components/SSModalToaster', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/components/SSPinAuth', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/components/SSScreenCaptureGuard', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/components/SSSeedQR', () => ({
  __esModule: true,
  default: () => null
}))

const MNEMONIC = 'legal winner thank year wave sausage'
const WIF = 'KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn'

function renderExport(reveal: SecretReveal) {
  const onAskForPin = jest.fn()
  const rendered: { current: ReactTestRenderer | null } = { current: null }
  act(() => {
    rendered.current = create(
      createElement(SSSeedWordsExport, {
        keyName: 'Key 1',
        mnemonicWordList: 'english',
        onAskForPin,
        onBack: jest.fn(),
        onPinDismiss: jest.fn(),
        onPinSuccess: jest.fn(),
        reveal,
        title: 'View seed words'
      })
    )
  })
  if (!rendered.current) {
    throw new Error('nothing was rendered')
  }
  return { onAskForPin, renderer: rendered.current }
}

const HIDDEN_REVEALS: SecretReveal[] = [
  { status: 'locked' },
  { status: 'dismissed' },
  { status: 'empty' }
]

const REVEALS: SecretReveal[] = [
  ...HIDDEN_REVEALS,
  { mnemonic: MNEMONIC, status: 'mnemonic' },
  { status: 'wif', wif: WIF }
]

describe('seed words export', () => {
  it.each(REVEALS)('blocks screen capture while $status', (reveal) => {
    const { renderer } = renderExport(reveal)

    expect(renderer.root.findAllByType(SSScreenCaptureGuard)).toHaveLength(1)
  })

  it.each(HIDDEN_REVEALS)('shows no secret while $status', (reveal) => {
    const { renderer } = renderExport(reveal)

    expect(renderer.root.findAllByType(SSMnemonicGrid)).toHaveLength(0)
  })

  it('asks for the PIN only while locked', () => {
    const locked = renderExport({ status: 'locked' })
    const dismissed = renderExport({ status: 'dismissed' })

    expect(locked.renderer.root.findAllByType(SSPinAuth)).toHaveLength(1)
    expect(dismissed.renderer.root.findAllByType(SSPinAuth)).toHaveLength(0)
  })

  it('can ask for the PIN again after it was dismissed', () => {
    const { onAskForPin, renderer } = renderExport({ status: 'dismissed' })
    const button = renderer.root
      .findAllByType(SSButton)
      .find(({ props }) => props.label === t('account.seed.enterPinToView'))

    act(() => button?.props.onPress())

    expect(onAskForPin).toHaveBeenCalledTimes(1)
  })

  it('shows every word of a revealed mnemonic', () => {
    const { renderer } = renderExport({
      mnemonic: MNEMONIC,
      status: 'mnemonic'
    })

    expect(renderer.root.findByType(SSMnemonicGrid).props.words).toStrictEqual(
      MNEMONIC.split(' ')
    )
  })

  it('passes the revealed mnemonic and its word list to the SeedQR', () => {
    const { renderer } = renderExport({
      mnemonic: MNEMONIC,
      status: 'mnemonic'
    })

    expect(renderer.root.findByType(SSSeedQR).props).toMatchObject({
      mnemonic: MNEMONIC,
      mnemonicWordList: 'english',
      visible: false
    })
  })

  it('shows a revealed private key without a mnemonic', () => {
    const { renderer } = renderExport({ status: 'wif', wif: WIF })

    expect(JSON.stringify(renderer.toJSON())).toContain(WIF)
    expect(renderer.root.findAllByType(SSMnemonicGrid)).toHaveLength(0)
  })
})
