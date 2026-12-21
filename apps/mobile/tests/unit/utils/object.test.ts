import { isRecord, omitKey, pickKeys } from '@/utils/object'

describe('isRecord', () => {
  it('accepts plain objects', () => {
    expect(isRecord({})).toBe(true)
    expect(isRecord({ key: 'value' })).toBe(true)
  })

  it('rejects arrays', () => {
    expect(isRecord([])).toBe(false)
    expect(isRecord([{ key: 'value' }])).toBe(false)
  })

  it('rejects null and primitives', () => {
    expect(isRecord(null)).toBe(false)
    expect(isRecord(undefined)).toBe(false)
    expect(isRecord('text')).toBe(false)
    expect(isRecord(1)).toBe(false)
    expect(isRecord(true)).toBe(false)
  })
})

describe('omitKey', () => {
  it('copies the record without the key and leaves the original alone', () => {
    const record = { a: 1, b: 2 }

    expect(omitKey(record, 'a')).toStrictEqual({ b: 2 })
    expect(record).toStrictEqual({ a: 1, b: 2 })
  })

  it('returns an equal copy when the key is missing', () => {
    expect(omitKey({ a: 1 }, 'z')).toStrictEqual({ a: 1 })
  })
})

describe('pickKeys', () => {
  it('keeps only listed keys', () => {
    expect(pickKeys({ a: 1, b: 2, c: 3 }, ['a', 'c'])).toStrictEqual({
      a: 1,
      c: 3
    })
  })

  it('skips keys record lacks', () => {
    expect(pickKeys({ a: 1 }, ['a', 'z'])).toStrictEqual({ a: 1 })
  })

  it('skips prototype keys', () => {
    expect(pickKeys({ a: 1 }, ['toString'])).toStrictEqual({})
  })
})
