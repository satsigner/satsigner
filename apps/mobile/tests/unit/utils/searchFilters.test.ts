import {
  describeQueryAndTags,
  getSortedUniqueTags,
  toggleTag
} from '@/utils/searchFilters'

describe('getSortedUniqueTags', () => {
  it('lists every tag once, sorted', () => {
    expect(
      getSortedUniqueTags(['work', 'food', 'work', 'kyc', 'food'])
    ).toStrictEqual(['food', 'kyc', 'work'])
  })
})

describe('toggleTag', () => {
  it('adds and removes a tag', () => {
    expect(toggleTag(['food'], 'friends')).toStrictEqual(['food', 'friends'])
    expect(toggleTag(['food', 'friends'], 'food')).toStrictEqual(['friends'])
  })
})

describe('describeQueryAndTags', () => {
  it('quotes the trimmed query and prefixes tags', () => {
    expect(
      describeQueryAndTags('  coffee ', ['food', 'friends'])
    ).toStrictEqual(['"coffee"', '#food', '#friends'])
  })

  it('skips a blank query', () => {
    expect(describeQueryAndTags('   ', ['food'])).toStrictEqual(['#food'])
    expect(describeQueryAndTags('', [])).toStrictEqual([])
  })
})
