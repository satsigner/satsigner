import { DEFAULT_PIN_MAX_TRIES } from '@/config/auth'
import { clampPinTries, toPinAttempts } from '@/utils/pinAttempts'

describe('toPinAttempts', () => {
  it('counts the tries left before the limit', () => {
    expect(toPinAttempts(2, 5)).toStrictEqual({ left: 3, status: 'counting' })
  })

  it('is exhausted once the failures reach the limit', () => {
    expect(toPinAttempts(5, 5)).toStrictEqual({ status: 'exhausted' })
  })

  it('stays exhausted when the limit was lowered below the failures', () => {
    expect(toPinAttempts(4, 3)).toStrictEqual({ status: 'exhausted' })
  })

  it('does not treat NaN or non-positive limits as exhausted', () => {
    expect(toPinAttempts(Number.NaN, 5)).toStrictEqual({
      left: 5,
      status: 'counting'
    })
    expect(toPinAttempts(0, Number.NaN)).toStrictEqual({
      left: DEFAULT_PIN_MAX_TRIES,
      status: 'counting'
    })
    expect(toPinAttempts(0, 0)).toStrictEqual({
      left: DEFAULT_PIN_MAX_TRIES,
      status: 'counting'
    })
  })
})

describe('clampPinTries', () => {
  it('clamps negative and NaN failure counts to 0', () => {
    expect(clampPinTries(-5, 5)).toBe(0)
    expect(clampPinTries(Number.NaN, 5)).toBe(0)
    expect(clampPinTries(10, 5)).toBe(4)
  })
})
