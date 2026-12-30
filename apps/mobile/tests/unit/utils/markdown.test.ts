import {
  collapseMarkdownSpacers,
  parseInlineSegments,
  parseMarkdownBlocks
} from '@/utils/markdown'

describe('parseMarkdownBlocks', () => {
  it('parses headings, lists, and code blocks', () => {
    const blocks = parseMarkdownBlocks(
      '# Title\n\nHello **world**\n\n- one\n- two\n\n```\ncode\n```'
    )

    expect(blocks[0]).toStrictEqual({
      level: 1,
      segments: [{ type: 'text', value: 'Title' }],
      type: 'heading'
    })
    expect(blocks[2]).toStrictEqual({
      segments: [
        { type: 'text', value: 'Hello ' },
        { segments: [{ type: 'text', value: 'world' }], type: 'bold' }
      ],
      type: 'paragraph'
    })
    expect(blocks[4]).toStrictEqual({
      ordered: false,
      segments: [{ type: 'text', value: 'one' }],
      type: 'list'
    })
    expect(blocks[7]).toStrictEqual({
      type: 'code',
      value: 'code'
    })
  })

  it('keeps the language label of a fenced code block', () => {
    const blocks = parseMarkdownBlocks('```ts\nconst a = 1\n```')
    expect(blocks).toStrictEqual([
      { language: 'ts', type: 'code', value: 'const a = 1' }
    ])
  })

  it('reads the language label after a longer opening fence', () => {
    const [block] = parseMarkdownBlocks('````ts\nconst a = 1\n````')
    expect(block).toMatchObject({ language: 'ts', type: 'code' })
  })

  it('drops a fence label that is not a language name', () => {
    const blocks = parseMarkdownBlocks('```<script>alert(1)</script>\nx\n```')
    expect(blocks).toStrictEqual([{ type: 'code', value: 'x' }])
  })

  it('leaves html as literal text', () => {
    const blocks = parseMarkdownBlocks('<img src="https://x" onerror="y">')
    expect(blocks).toStrictEqual([
      {
        segments: [
          { type: 'text', value: '<img src="https://x" onerror="y">' }
        ],
        type: 'paragraph'
      }
    ])
  })

  it('parses ordered lists with or without space after the marker', () => {
    const blocks = parseMarkdownBlocks(
      '4. Lorem ipsum\n4)Lorem ipsum\n  10. Ten'
    )

    expect(blocks[0]).toStrictEqual({
      index: 4,
      ordered: true,
      segments: [{ type: 'text', value: 'Lorem ipsum' }],
      type: 'list'
    })
    expect(blocks[1]).toStrictEqual({
      index: 4,
      ordered: true,
      segments: [{ type: 'text', value: 'Lorem ipsum' }],
      type: 'list'
    })
    expect(blocks[2]).toStrictEqual({
      index: 10,
      ordered: true,
      segments: [{ type: 'text', value: 'Ten' }],
      type: 'list'
    })
  })
})

describe('collapseMarkdownSpacers', () => {
  it('marks blocks after blank lines', () => {
    const blocks = parseMarkdownBlocks('One\n\nTwo')
    expect(collapseMarkdownSpacers(blocks)).toStrictEqual([
      {
        afterBreak: false,
        block: {
          segments: [{ type: 'text', value: 'One' }],
          type: 'paragraph'
        }
      },
      {
        afterBreak: true,
        block: {
          segments: [{ type: 'text', value: 'Two' }],
          type: 'paragraph'
        }
      }
    ])
  })
})

describe('parseInlineSegments', () => {
  it('parses links and inline code', () => {
    expect(
      parseInlineSegments('See [docs](https://example.com) and `code`')
    ).toStrictEqual([
      { type: 'text', value: 'See ' },
      { label: 'docs', type: 'link', url: 'https://example.com' },
      { type: 'text', value: ' and ' },
      { type: 'code', value: 'code' }
    ])
  })

  it('renders non-http(s) link schemes as plain text', () => {
    expect(
      parseInlineSegments('Tap [wallet](bitcoin:bc1qxy) now')
    ).toStrictEqual([
      { type: 'text', value: 'Tap ' },
      { type: 'text', value: '[wallet](bitcoin:bc1qxy)' },
      { type: 'text', value: ' now' }
    ])
  })

  it('parses a link inside bold or italic text', () => {
    const link = { label: 'shop', type: 'link', url: 'https://example.com/a_b' }

    expect(
      parseInlineSegments('**[shop](https://example.com/a_b)** (Food)')
    ).toStrictEqual([
      { segments: [link], type: 'bold' },
      { type: 'text', value: ' (Food)' }
    ])
    expect(
      parseInlineSegments('*see [shop](https://example.com/a_b) now*')
    ).toStrictEqual([
      {
        segments: [
          { type: 'text', value: 'see ' },
          link,
          { type: 'text', value: ' now' }
        ],
        type: 'italic'
      }
    ])
  })

  it('keeps an unsafe link inside bold text as plain text', () => {
    expect(parseInlineSegments('**[pay](bitcoin:bc1qxy)**')).toStrictEqual([
      {
        segments: [{ type: 'text', value: '[pay](bitcoin:bc1qxy)' }],
        type: 'bold'
      }
    ])
  })

  it('parses bare http(s) URLs into link segments', () => {
    expect(
      parseInlineSegments('Read https://satsigner.com/docs for more.')
    ).toStrictEqual([
      { type: 'text', value: 'Read ' },
      {
        label: 'https://satsigner.com/docs',
        type: 'link',
        url: 'https://satsigner.com/docs'
      },
      { type: 'text', value: ' for more.' }
    ])
  })

  it('keeps bare URLs with underscores intact without splitting emphasis', () => {
    expect(
      parseInlineSegments(
        'See https://example.com/foo_bar_baz and *italic* and `https://example.com/code_url`'
      )
    ).toStrictEqual([
      { type: 'text', value: 'See ' },
      {
        label: 'https://example.com/foo_bar_baz',
        type: 'link',
        url: 'https://example.com/foo_bar_baz'
      },
      { type: 'text', value: ' and ' },
      { segments: [{ type: 'text', value: 'italic' }], type: 'italic' },
      { type: 'text', value: ' and ' },
      { type: 'code', value: 'https://example.com/code_url' }
    ])
  })

  it.each(['docs', 'the docs'])(
    'keeps the "%s" link right after a bare URL',
    (label) => {
      expect(
        parseInlineSegments(
          `https://example.com/[${label}](https://docs.example.org)`
        )
      ).toStrictEqual([
        {
          label: 'https://example.com/',
          type: 'link',
          url: 'https://example.com/'
        },
        { label, type: 'link', url: 'https://docs.example.org' }
      ])
    }
  )

  it.each([
    'https://example.com/a_b_c',
    'https://example.com/a_(b)',
    'https://example.com/x]y_[z]',
    'https://example.com/[z](b)'
  ])('keeps the delimiters of %s in one link', (url) => {
    expect(parseInlineSegments(url)).toStrictEqual([
      { label: url, type: 'link', url }
    ])
  })

  it('parses Markdown inside a URL that does not start at a boundary', () => {
    expect(
      parseInlineSegments(
        'See prefixhttps://example.com/[docs](https://docs.example.org)'
      )
    ).toStrictEqual([
      { type: 'text', value: 'See prefixhttps://example.com/' },
      { label: 'docs', type: 'link', url: 'https://docs.example.org' }
    ])
  })

  it('parses Markdown inside a URL that is not valid', () => {
    expect(
      parseInlineSegments(
        'See https://example.com:99999999/[docs](https://docs.example.org) *now*'
      )
    ).toStrictEqual([
      { type: 'text', value: 'See ' },
      { type: 'text', value: 'https://example.com:99999999/' },
      { label: 'docs', type: 'link', url: 'https://docs.example.org' },
      { type: 'text', value: ' ' },
      { segments: [{ type: 'text', value: 'now' }], type: 'italic' }
    ])
  })

  it('keeps the punctuation after a bare URL as text', () => {
    expect(
      parseInlineSegments('(see https://example.com/a_(b)). *Next*')
    ).toStrictEqual([
      { type: 'text', value: '(see ' },
      {
        label: 'https://example.com/a_(b)',
        type: 'link',
        url: 'https://example.com/a_(b)'
      },
      { type: 'text', value: '). ' },
      { segments: [{ type: 'text', value: 'Next' }], type: 'italic' }
    ])
  })
})
