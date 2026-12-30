import { createElement } from 'react'
import { StyleSheet, Text } from 'react-native'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import SSLinkedText from '@/components/SSLinkedText'
import { confirmOpenExternalUrl } from '@/utils/openExternalLink'

jest.mock<typeof import('@/utils/openExternalLink')>(
  '@/utils/openExternalLink',
  () => ({
    confirmOpenExternalUrl: jest.fn(),
    openExternalUrl: jest.fn()
  })
)

const URL = 'https://example.com'
const NOTE_STYLE = { fontSize: 15, lineHeight: 22 }

function renderTexts(linksEnabled: boolean) {
  const rendered: { current: ReactTestRenderer | null } = { current: null }
  act(() => {
    rendered.current = create(
      createElement(SSLinkedText, {
        linksEnabled,
        style: NOTE_STYLE,
        text: `See ${URL} now`,
        type: 'mono',
        weight: 'bold'
      })
    )
  })
  return rendered.current?.root.findAllByType(Text) ?? []
}

describe('links in a plain text', () => {
  it('have the typography of the text around them', () => {
    const [parent, link] = renderTexts(true)
    const parentStyle = StyleSheet.flatten(parent.props.style)

    expect(link.props.children).toBe(URL)
    expect(StyleSheet.flatten(link.props.style)).toStrictEqual({
      ...parentStyle,
      color: expect.any(String),
      textDecorationLine: 'underline'
    })
    expect(parentStyle).toMatchObject(NOTE_STYLE)
  })

  it('ask before they open', () => {
    const [, link] = renderTexts(true)
    link.props.onPress()

    expect(confirmOpenExternalUrl).toHaveBeenCalledWith(URL)
  })

  it('are plain text when links are off', () => {
    expect(renderTexts(false)).toHaveLength(1)
  })
})
