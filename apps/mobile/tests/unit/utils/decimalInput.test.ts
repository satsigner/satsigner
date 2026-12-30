import {
  clampNumberText,
  cleanDecimalInput,
  normalizeDecimalSeparator,
  replaceTypedComma
} from '@/utils/decimalInput'

describe('normalizeDecimalSeparator', () => {
  it.each([
    ['1,5', '1.5'],
    ['1.5', '1.5'],
    ['1,', '1.'],
    ['1,234.56', '1234.56'],
    ['1.234,56', '1234.56'],
    ['1,234,567.8', '1234567.8']
  ])('reads %s as %s', (text, expected) => {
    expect(normalizeDecimalSeparator(text)).toBe(expected)
  })
})

describe('cleanDecimalInput', () => {
  it.each([
    ['10,5', '10.5'],
    ['10,5,', '10.5'],
    [' 10.5 EUR', '10.5'],
    ['abc', ''],
    ['', '']
  ])('cleans "%s" to "%s"', (text, expected) => {
    expect(cleanDecimalInput(text)).toBe(expected)
  })
})

describe('replaceTypedComma', () => {
  it.each([
    ['1,', '1', '1.'],
    ['1,234,', '1,234', '1,234.'],
    ['1,,234', '1,234', '1.,234'],
    ['12,34', '1234', '12.34'],
    ['01,', '1', '01.'],
    ['01,5', '1.', '01.5']
  ])('turns the comma typed in %s into a point', (text, previous, expected) => {
    expect(replaceTypedComma(text, previous)).toBe(expected)
  })

  it.each([
    ['1,2345', '1,234'],
    ['1,23456', '12,345'],
    ['1,23', '1,234'],
    ['1,234', '']
  ])('keeps the grouping commas of %s', (text, previous) => {
    expect(replaceTypedComma(text, previous)).toBe(text)
  })
})

describe('clampNumberText', () => {
  const limits = { fallback: '99999', max: 152_518, min: 546 }

  it.each([
    ['100', '546'],
    ['999999', '152518'],
    ['60000', '60000'],
    ['546', '546']
  ])('gives the allowed number nearest to %s', (text, expected) => {
    expect(clampNumberText(text, limits)).toBe(expected)
  })

  it.each(['', '.'])('keeps the earlier number for "%s"', (text) => {
    expect(clampNumberText(text, limits)).toBe('99999')
  })

  it('keeps the earlier number when no number is allowed', () => {
    expect(clampNumberText('600', { ...limits, max: 100 })).toBe('99999')
  })

  it('reads a decimal that is still being typed', () => {
    expect(clampNumberText('1.', { fallback: '5', max: 10, min: 1 })).toBe('1')
  })
})
