import { firstParam } from '@/utils/searchParams'

describe('firstParam', () => {
  it.each([
    ['id', 'id'],
    [['id', 'other'], 'id'],
    [[], undefined],
    [undefined, undefined]
  ])('reads %j as %j', (param, value) => {
    expect(firstParam(param)).toBe(value)
  })
})
