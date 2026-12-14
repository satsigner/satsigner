import {
  getAccountPasswordFailures,
  isValidAccountPassword,
  normalizeAccountPassword
} from '@/utils/accountPasswordRules'

describe('getAccountPasswordFailures', () => {
  it('accepts a password that meets every rule', () => {
    expect(getAccountPasswordFailures('Correct-Horse9')).toStrictEqual([])
    expect(isValidAccountPassword('Correct-Horse9')).toBe(true)
  })

  it('lists every rule an empty password breaks', () => {
    expect(getAccountPasswordFailures('')).toStrictEqual([
      'length',
      'lowercase',
      'uppercase',
      'digit',
      'symbol'
    ])
  })

  it('needs at least 8 and at most 128 characters', () => {
    expect(getAccountPasswordFailures('Ab1!xyz')).toStrictEqual(['length'])
    expect(getAccountPasswordFailures(`Ab1!${'x'.repeat(125)}`)).toStrictEqual([
      'length'
    ])
  })

  it('needs each character class', () => {
    expect(getAccountPasswordFailures('ABCDEF1!')).toStrictEqual(['lowercase'])
    expect(getAccountPasswordFailures('abcdef1!')).toStrictEqual(['uppercase'])
    expect(getAccountPasswordFailures('Abcdefg!')).toStrictEqual(['digit'])
    expect(getAccountPasswordFailures('Abcdefg1')).toStrictEqual(['symbol'])
  })

  it('counts a space and non-ASCII letters', () => {
    expect(getAccountPasswordFailures('Ünïcode 1')).toStrictEqual([])
  })

  it('refuses common passwords whatever the case', () => {
    expect(getAccountPasswordFailures('P@ssw0rd')).toStrictEqual(['common'])
    expect(getAccountPasswordFailures('Bitcoin123!')).toStrictEqual(['common'])
  })
})

describe('normalizeAccountPassword', () => {
  it('treats composed and decomposed characters as the same password', () => {
    expect(normalizeAccountPassword('e\u0301')).toBe(
      normalizeAccountPassword('\u00E9')
    )
  })
})
