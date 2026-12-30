import { getNewLabelTags } from '@/utils/label'

describe('getNewLabelTags', () => {
  it('returns the selected tags the known list lacks', () => {
    expect(
      getNewLabelTags(
        { labelText: 'Coffee', selectedTags: ['food', 'zzcancel'] },
        ['food']
      )
    ).toStrictEqual(['zzcancel'])
  })

  it('keeps a selected tag with characters outside a hashtag word', () => {
    expect(
      getNewLabelTags({ labelText: 'Lunch', selectedTags: ['road-trip'] }, [])
    ).toStrictEqual(['road-trip'])
  })

  it('adds hashtags still typed in the label text', () => {
    expect(
      getNewLabelTags({ labelText: 'Coffee #food', selectedTags: ['rent'] }, [])
    ).toStrictEqual(['rent', 'food'])
  })

  it('returns nothing when every tag is known', () => {
    expect(
      getNewLabelTags({ labelText: 'Coffee #food', selectedTags: ['rent'] }, [
        'food',
        'rent'
      ])
    ).toStrictEqual([])
  })

  it('returns nothing for a label without tags', () => {
    expect(
      getNewLabelTags({ labelText: 'Coffee', selectedTags: [] }, [])
    ).toStrictEqual([])
  })

  it('returns a repeated tag once', () => {
    expect(
      getNewLabelTags({ labelText: '#trip', selectedTags: ['trip'] }, [])
    ).toStrictEqual(['trip'])
  })
})
