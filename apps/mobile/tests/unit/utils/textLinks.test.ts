import { parseTextLinks } from '@/utils/textLinks'

describe('parseTextLinks', () => {
  it('returns plain text as a single text segment when no links exist', () => {
    expect(parseTextLinks('Just a regular nostr note.')).toStrictEqual([
      { type: 'text', value: 'Just a regular nostr note.' }
    ])
  })

  it('splits out http and https links', () => {
    expect(
      parseTextLinks('Check https://satsigner.com and http://example.org/docs')
    ).toStrictEqual([
      { type: 'text', value: 'Check ' },
      { type: 'link', url: 'https://satsigner.com' },
      { type: 'text', value: ' and ' },
      { type: 'link', url: 'http://example.org/docs' }
    ])
  })

  it('strips trailing sentence punctuation from URLs', () => {
    expect(
      parseTextLinks('Visit https://example.com/path, then check https://a.b!')
    ).toStrictEqual([
      { type: 'text', value: 'Visit ' },
      { type: 'link', url: 'https://example.com/path' },
      { type: 'text', value: ', then check ' },
      { type: 'link', url: 'https://a.b' },
      { type: 'text', value: '!' }
    ])
  })

  it('keeps balanced parentheses in URLs while stripping enclosing ones', () => {
    expect(
      parseTextLinks(
        '(see https://en.wikipedia.org/wiki/Bitcoin_(disambiguation)).'
      )
    ).toStrictEqual([
      { type: 'text', value: '(see ' },
      {
        type: 'link',
        url: 'https://en.wikipedia.org/wiki/Bitcoin_(disambiguation)'
      },
      { type: 'text', value: ').' }
    ])
  })

  it.each(['https://a.com/x)y_(z)', 'https://a.com/x]y_[z]'])(
    'keeps the balanced end of %s after an earlier unmatched closer',
    (url) => {
      expect(parseTextLinks(url)).toStrictEqual([{ type: 'link', url }])
    }
  )

  it('ends a URL where a Markdown link starts', () => {
    expect(
      parseTextLinks('https://a.com/[docs](https://b.com) end')
    ).toStrictEqual([
      { type: 'link', url: 'https://a.com/' },
      { type: 'text', value: '[docs](' },
      { type: 'link', url: 'https://b.com' },
      { type: 'text', value: ') end' }
    ])
  })

  it('ignores non-http schemes', () => {
    expect(
      parseTextLinks('Pay bitcoin:bc1qxy or javascript:alert(1)')
    ).toStrictEqual([
      { type: 'text', value: 'Pay bitcoin:bc1qxy or javascript:alert(1)' }
    ])
  })

  it('does not linkify URLs inside HTML attributes', () => {
    expect(parseTextLinks('<img src="https://x" onerror="y">')).toStrictEqual([
      { type: 'text', value: '<img src="https://x" onerror="y">' }
    ])
  })

  it('trims long runs of trailing delimiters', () => {
    const trailing = ')'.repeat(2000)
    expect(parseTextLinks(`https://example.com/path${trailing}`)).toStrictEqual(
      [
        { type: 'link', url: 'https://example.com/path' },
        { type: 'text', value: trailing }
      ]
    )
  })

  it('handles empty text', () => {
    expect(parseTextLinks('')).toStrictEqual([{ type: 'text', value: '' }])
  })
})
