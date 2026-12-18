import { getNewLabelTags } from '@/utils/label'

describe('getNewLabelTags', () => {
  it('returns the tags of the label the known list lacks', () => {
    expect(getNewLabelTags('Coffee #food #zzcancel', ['food'])).toStrictEqual([
      'zzcancel'
    ])
  })

  it('returns nothing when every tag is known', () => {
    expect(getNewLabelTags('Coffee #food', ['food', 'rent'])).toStrictEqual([])
  })

  it('returns nothing for a label without tags', () => {
    expect(getNewLabelTags('Coffee', [])).toStrictEqual([])
  })

  it('returns a repeated tag once', () => {
    expect(getNewLabelTags('#trip #trip', [])).toStrictEqual(['trip'])
  })
})
