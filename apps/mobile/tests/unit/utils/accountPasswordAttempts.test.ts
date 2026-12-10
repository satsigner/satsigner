import { PIN_LOCKOUT_FREE_FAILURES } from '@/config/auth'
import {
  getAccountPasswordGate,
  NO_ATTEMPT,
  recordAccountPasswordFailure
} from '@/utils/accountPasswordAttempts'

const NOW = 1_000_000

describe('recordAccountPasswordFailure', () => {
  it('never deletes under the unlimited policy', () => {
    const attempt = { failed: 99, lockedUntil: 0 }

    const result = recordAccountPasswordFailure(attempt, 'unlimited', 3, NOW)

    expect(result.status).toBe('retry')
  })

  it('locks the prompt past the free failures under the unlimited policy', () => {
    const attempt = { failed: PIN_LOCKOUT_FREE_FAILURES, lockedUntil: 0 }

    const result = recordAccountPasswordFailure(attempt, 'unlimited', 3, NOW)

    expect(
      result.status === 'retry' && result.attempt.lockedUntil
    ).toBeGreaterThan(NOW)
  })

  it('counts down and deletes at the limit under the delete policy', () => {
    const first = recordAccountPasswordFailure(NO_ATTEMPT, 'delete', 2, NOW)
    expect(first).toStrictEqual({
      attempt: { failed: 1, lockedUntil: 0 },
      left: 1,
      status: 'retry'
    })

    const second = recordAccountPasswordFailure(
      { failed: 1, lockedUntil: 0 },
      'delete',
      2,
      NOW
    )
    expect(second).toStrictEqual({ status: 'delete' })
  })

  it('deletes at the next wrong try after failures counted while unlimited', () => {
    const attempt = { failed: 12, lockedUntil: 0 }

    expect(
      recordAccountPasswordFailure(attempt, 'delete', 5, NOW)
    ).toStrictEqual({ status: 'delete' })
  })
})

describe('getAccountPasswordGate', () => {
  it('is locked until the lockout passes', () => {
    expect(
      getAccountPasswordGate({ failed: 9, lockedUntil: NOW + 1 }, NOW)
    ).toBe('locked')
    expect(getAccountPasswordGate({ failed: 9, lockedUntil: NOW }, NOW)).toBe(
      'open'
    )
  })
})
