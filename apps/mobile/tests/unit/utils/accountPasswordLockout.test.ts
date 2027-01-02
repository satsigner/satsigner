import { getAccountPasswordLockedMessage } from '@/utils/accountPasswordLockout'

const NOW = 1_700_000_000_000

describe('getAccountPasswordLockedMessage', () => {
  it('tells the time left in the lockout', () => {
    expect(getAccountPasswordLockedMessage(NOW + 30_000, NOW)).toContain('0:30')
  })

  it('says nothing once the lockout is over', () => {
    expect(getAccountPasswordLockedMessage(NOW, NOW)).toBe('')
  })
})
