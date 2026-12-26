import { createElement } from 'react'
import { TextInput } from 'react-native'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import SSLNURLDetails from '@/components/SSLNURLDetails'

const COMMENT_PLACEHOLDER = 'Enter comment'

function findCommentInputs(commentAllowed?: number) {
  const rendered: { current: ReactTestRenderer | null } = { current: null }
  act(() => {
    rendered.current = create(
      createElement(SSLNURLDetails, {
        amount: '',
        btcPrice: 0,
        comment: '',
        fiatCurrency: 'USD',
        fiatEnabled: false,
        isFetching: false,
        lnurlDetails: {
          callback: 'https://service.example.com/pay',
          commentAllowed,
          maxSendable: 1_000_000,
          metadata: '[["text/plain","Service"]]',
          minSendable: 1000,
          tag: 'payRequest'
        },
        onAmountChange: jest.fn(),
        onCommentChange: jest.fn()
      })
    )
  })
  const inputs = rendered.current?.root.findAllByType(TextInput) ?? []
  return inputs.filter(({ props }) => props.placeholder === COMMENT_PLACEHOLDER)
}

describe('comment of an LNURL payment', () => {
  it.each([undefined, 0])(
    'cannot be typed when the service allows %s characters',
    (commentAllowed) => {
      expect(findCommentInputs(commentAllowed)).toHaveLength(0)
    }
  )

  it('is limited to the length the service allows', () => {
    const [input] = findCommentInputs(140)

    expect(input.props.maxLength).toBe(140)
  })
})
