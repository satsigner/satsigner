import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestInstance, ReactTestRenderer } from 'react-test-renderer'

import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSLabelConflict, { detectConflcits } from '@/components/SSLabelConflict'
import type { Conflict } from '@/components/SSLabelConflict'
import SSTextInput from '@/components/SSTextInput'
import { t } from '@/locales'
import type { Label } from '@/types/bips/329'

jest.mock<Record<string, unknown>>('expo-router', () => ({}))
jest.mock<Record<string, unknown>>('expo-router/react-navigation', () => ({}))
jest.mock<Record<string, unknown>>('react-native-worklets', () => ({}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => ({
  createAnimatedComponent: (component: unknown) => component
}))
jest.mock<Record<string, unknown>>('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: 'KeyboardAwareScrollView'
}))

function label(ref: string, text: string): Label {
  return { label: text, ref, type: 'addr' }
}

describe('detectConflcits', () => {
  it('finds labels whose text differs', () => {
    const current = label('a', 'mine')
    const incoming = label('a', 'theirs')

    expect(detectConflcits([current], [incoming])).toStrictEqual([
      [current, incoming]
    ])
  })

  it.each([
    ['cleared', [label('a', '')]],
    ['equal', [label('a', 'theirs')]],
    ['missing', []]
  ])('finds no conflict with a stored label that is %s', (_case, stored) => {
    expect(detectConflcits(stored, [label('a', 'theirs')])).toStrictEqual([])
  })
})

describe('manual conflict resolution', () => {
  function renderConflicts(count: number) {
    const conflicts = Array.from({ length: count }, (_, index): Conflict => {
      const ref = `address-${index}`
      return [label(ref, 'mine'), label(ref, 'theirs')]
    })
    const rendered: { current: ReactTestRenderer | null } = { current: null }
    act(() => {
      rendered.current = create(
        createElement(SSLabelConflict, { conflicts, onResolve: jest.fn() })
      )
    })
    return rendered.current?.root
  }

  function pressButton(root: ReactTestInstance | undefined, text: string) {
    const [button] =
      root
        ?.findAllByType(SSButton)
        .filter(({ props }) => props.label === text) ?? []
    act(() => button.props.onPress())
  }

  function pickStrategy(root: ReactTestInstance | undefined, strategy: string) {
    const [checkbox] =
      root
        ?.findAllByType(SSCheckbox)
        .filter(({ props }) => props.label === strategy) ?? []
    act(() => checkbox.props.onPress())
  }

  it.each([2, 6])('starts over when picked again for %i conflicts', (count) => {
    const root = renderConflicts(count)

    pickStrategy(root, 'manual')
    pressButton(root, t('common.next'))
    pickStrategy(root, 'incoming')
    expect(root?.findAllByType(SSTextInput)).toHaveLength(count - 1)

    pressButton(root, t('common.back'))
    pickStrategy(root, 'incoming')
    pickStrategy(root, 'manual')
    pressButton(root, t('common.next'))

    expect(root?.findAllByType(SSTextInput)).toHaveLength(count)
  })
})
