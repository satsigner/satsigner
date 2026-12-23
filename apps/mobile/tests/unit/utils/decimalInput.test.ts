import {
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
    ['1,,234', '1,234', '1,.234'],
    ['12,34', '1234', '12.34']
  ])('turns the comma typed in %s into a point', (text, previous, expected) => {
    expect(replaceTypedComma(text, previous)).toBe(expected)
  })

  it.each([
    ['1,2345', '1,234'],
    ['1,23', '1,234'],
    ['1,234', '']
  ])('keeps the grouping commas of %s', (text, previous) => {
    expect(replaceTypedComma(text, previous)).toBe(text)
  })
})
