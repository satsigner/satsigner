import { useAuthStore } from '@/store/auth'
import type { Key } from '@/types/models/Account'
import { unlockAccountSecrets } from '@/utils/accountPassword'
import {
  checkAccountPassword,
  submitAccountPassword
} from '@/utils/accountPasswordUnlock'
import { deleteBitcoinAccount } from '@/utils/deleteBitcoinAccount'

jest.mock<typeof import('@/utils/accountPassword')>(
  '@/utils/accountPassword',
  () => ({
    ...jest.requireActual<typeof import('@/utils/accountPassword')>(
      '@/utils/accountPassword'
    ),
    unlockAccountSecrets: jest.fn()
  })
)
jest.mock<typeof import('@/utils/deleteBitcoinAccount')>(
  '@/utils/deleteBitcoinAccount',
  () => ({ deleteBitcoinAccount: jest.fn() })
)

const key: Key = {
  creationType: 'importMnemonic',
  index: 0,
  iv: '',
  secret: ''
}
const account = { id: 'acc-1', keys: [key] }
const NOW = 1_000_000

describe('submitAccountPassword', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useAuthStore.setState(useAuthStore.getInitialState(), true)
  })

  it('unlocks and forgets earlier wrong passwords', async () => {
    useAuthStore.setState({
      accountPasswordAttempts: { [account.id]: { failed: 2, lockedUntil: 0 } }
    })
    jest.mocked(unlockAccountSecrets).mockResolvedValue([{ mnemonic: 'seed' }])

    const result = await submitAccountPassword(account, 'right', NOW)

    expect(result).toStrictEqual({
      kind: 'unlocked',
      secrets: [{ mnemonic: 'seed' }]
    })
    expect(useAuthStore.getState().accountPasswordAttempts).toStrictEqual({})
  })

  it('counts a wrong password and deletes nothing by default', async () => {
    jest.mocked(unlockAccountSecrets).mockResolvedValue(null)

    for (let i = 0; i < 20; i += 1) {
      await submitAccountPassword(account, 'wrong', NOW + i * 10_000_000)
    }

    expect(deleteBitcoinAccount).not.toHaveBeenCalled()
    expect(
      useAuthStore.getState().accountPasswordAttempts[account.id]?.failed
    ).toBe(20)
  })

  it('checks no password while the lockout runs', async () => {
    useAuthStore.setState({
      accountPasswordAttempts: {
        [account.id]: { failed: 9, lockedUntil: NOW + 30_000 }
      }
    })

    const result = await submitAccountPassword(account, 'right', NOW)

    expect(result).toStrictEqual({ kind: 'locked', lockedUntil: NOW + 30_000 })
    expect(unlockAccountSecrets).not.toHaveBeenCalled()
  })

  it('reports the lockout on the wrong password that starts it', async () => {
    useAuthStore.setState({
      accountPasswordAttempts: { [account.id]: { failed: 5, lockedUntil: 0 } }
    })
    jest.mocked(unlockAccountSecrets).mockResolvedValue(null)

    const result = await submitAccountPassword(account, 'wrong', NOW)

    expect(result).toStrictEqual({ kind: 'locked', lockedUntil: NOW + 30_000 })
  })

  it('reports a wrong password while free tries are left', async () => {
    useAuthStore.setState({
      accountPasswordAttempts: { [account.id]: { failed: 3, lockedUntil: 0 } }
    })
    jest.mocked(unlockAccountSecrets).mockResolvedValue(null)

    const result = await submitAccountPassword(account, 'wrong', NOW)

    expect(result).toStrictEqual({ kind: 'wrong', left: undefined })
  })

  it('deletes the account at the limit when the delete option is on', async () => {
    useAuthStore.setState({
      accountPasswordMaxTries: 3,
      accountPasswordTriesPolicy: 'delete'
    })
    jest.mocked(unlockAccountSecrets).mockResolvedValue(null)

    await expect(
      submitAccountPassword(account, 'wrong', NOW)
    ).resolves.toStrictEqual({ kind: 'wrong', left: 2 })
    await submitAccountPassword(account, 'wrong', NOW)
    await expect(
      submitAccountPassword(account, 'wrong', NOW)
    ).resolves.toStrictEqual({ kind: 'deleted' })

    expect(deleteBitcoinAccount).toHaveBeenCalledWith(account.id)
    expect(useAuthStore.getState().accountPasswordAttempts).toStrictEqual({})
  })
})

describe('checkAccountPassword', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useAuthStore.setState(useAuthStore.getInitialState(), true)
  })

  it('counts a failed password change like a wrong prompt entry', async () => {
    const change = jest.fn().mockResolvedValue(null)

    await checkAccountPassword(account.id, change, NOW)

    expect(change).toHaveBeenCalledTimes(1)
    expect(
      useAuthStore.getState().accountPasswordAttempts[account.id]?.failed
    ).toBe(1)
  })

  it('runs no password change while the lockout runs', async () => {
    useAuthStore.setState({
      accountPasswordAttempts: {
        [account.id]: { failed: 9, lockedUntil: NOW + 30_000 }
      }
    })
    const change = jest.fn().mockResolvedValue(true)

    const result = await checkAccountPassword(account.id, change, NOW)

    expect(result).toStrictEqual({ kind: 'locked', lockedUntil: NOW + 30_000 })
    expect(change).not.toHaveBeenCalled()
  })
})
