import { createElement } from 'react'
import { StyleSheet, TextInput } from 'react-native'
import { act, create } from 'react-test-renderer'

import SSInputOutline from '@/components/SSInputOutline'
import SSTextInput from '@/components/SSTextInput'
import type { SSTextInputProps } from '@/components/SSTextInput'
import { Colors } from '@/styles'

jest.mock<Record<string, unknown>>('expo-router', () => ({}))
jest.mock<Record<string, unknown>>('expo-router/react-navigation', () => ({}))

function renderBorders(props: SSTextInputProps) {
  const mounted: ReturnType<typeof create>[] = []
  act(() => {
    mounted.push(create(createElement(SSTextInput, props)))
  })
  const [{ root }] = mounted
  const [outline] = root.findAllByType(SSInputOutline)
  return {
    input: StyleSheet.flatten(root.findByType(TextInput).props.style),
    outline: outline && StyleSheet.flatten(outline.props.style)
  }
}

describe('text input outline', () => {
  it.each<[string, SSTextInputProps, string, number]>([
    ['the outline variant', { variant: 'outline' }, Colors.gray[400], 1],
    ['a valid status', { status: 'valid' }, Colors.mainGreen, 1],
    ['an invalid status', { status: 'invalid' }, Colors.error, 1],
    [
      'a border set by the screen',
      { style: { borderColor: Colors.error, borderWidth: 2 } },
      Colors.error,
      2
    ]
  ])('draws %s on the wrapper', (_case, props, borderColor, borderWidth) => {
    const { input, outline } = renderBorders(props)
    expect(outline).toMatchObject({ borderColor, borderWidth })
    expect(input).toMatchObject({ borderColor: 'transparent', borderWidth })
  })

  it('draws no outline on a field without a border', () => {
    expect(renderBorders({}).outline).toBeUndefined()
  })
})
