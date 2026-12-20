import { getAccountPasswordSettingsError } from '@/hooks/useAccountPasswordSettings'

const NOW_MS = 1_700_000_000_000

describe('getAccountPasswordSettingsError', () => {
  it('reports nothing for a running lockout the form counts down', () => {
    expect(
      getAccountPasswordSettingsError(
        { kind: 'locked', lockedUntil: NOW_MS + 30_000 },
        NOW_MS
      )
    ).toBeNull()
  })

  it('says nothing changed when the lockout ran out during the check', () => {
    expect(
      getAccountPasswordSettingsError(
        { kind: 'locked', lockedUntil: NOW_MS - 1 },
        NOW_MS
      )
    ).toBe('Could not update the password. Nothing was changed.')
  })

  it('reports a wrong password with the tries left', () => {
    expect(
      getAccountPasswordSettingsError({ kind: 'wrong', left: 2 }, NOW_MS)
    ).toBe(
      'Wrong current password\n2 tries left before this account is deleted'
    )
  })
})
