import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useAccountPasswordLockout } from '@/hooks/useAccountPasswordLockout'
import { useAuthStore } from '@/store/auth'

type Lockout = ReturnType<typeof useAccountPasswordLockout>

const ACCOUNT_ID = 'acc-1'
const LOCKOUT_MS = 30_000
const mounted: ReactTestRenderer[] = []

function renderLockout(sinceMs = 0) {
  const hook: { current: Lockout | null } = { current: null }
  function Harness() {
    hook.current = useAccountPasswordLockout(ACCOUNT_ID, sinceMs)
    return null
  }
  act(() => {
    mounted.push(create(createElement(Harness)))
  })
  return hook
}

function lockAccount(lockedUntil: number) {
  act(() => {
    useAuthStore
      .getState()
      .setAccountPasswordAttempt(ACCOUNT_ID, { failed: 3, lockedUntil })
  })
}

describe('useAccountPasswordLockout', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
    useAuthStore.setState(useAuthStore.getInitialState(), true)
    jest.useRealTimers()
  })

  it('is open when the account has no lockout', () => {
    const hook = renderLockout()

    expect(hook.current).toStrictEqual({ locked: false, message: '' })
  })

  it('counts a running lockout down and opens when it ends', () => {
    lockAccount(Date.now() + LOCKOUT_MS)
    const hook = renderLockout()

    expect(hook.current?.locked).toBe(true)
    expect(hook.current?.message).toContain('0:30')

    act(() => {
      jest.advanceTimersByTime(5000)
    })

    expect(hook.current?.message).toContain('0:25')

    act(() => {
      jest.advanceTimersByTime(LOCKOUT_MS)
    })

    expect(hook.current).toStrictEqual({ locked: false, message: '' })
    expect(jest.getTimerCount()).toBe(0)
  })

  it('counts from the time it is given when its clock read earlier', () => {
    const submittedAtMs = Date.now() + LOCKOUT_MS
    const hook = renderLockout(submittedAtMs)
    jest.setSystemTime(submittedAtMs)
    lockAccount(submittedAtMs + LOCKOUT_MS)

    expect(hook.current?.message).toContain('0:30')
  })

  it('is open once a past lockout has run out', () => {
    lockAccount(Date.now() - 1)
    const hook = renderLockout()

    expect(hook.current).toStrictEqual({ locked: false, message: '' })
  })
})
