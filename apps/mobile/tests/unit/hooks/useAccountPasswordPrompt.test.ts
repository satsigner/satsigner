import { router } from 'expo-router'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useAccountPasswordPrompt } from '@/hooks/useAccountPasswordPrompt'
import { useAuthStore } from '@/store/auth'
import type { Key, UnlockedSecret } from '@/types/models/Account'
import { submitAccountPassword } from '@/utils/accountPasswordUnlock'

jest.mock<typeof import('expo-router')>('expo-router', () => ({
  router: { replace: jest.fn() }
}))
jest.mock<typeof import('@/utils/accountPasswordUnlock')>(
  '@/utils/accountPasswordUnlock',
  () => ({ submitAccountPassword: jest.fn() })
)

type Prompt = ReturnType<typeof useAccountPasswordPrompt>

const key: Key = {
  creationType: 'importMnemonic',
  index: 0,
  iv: '',
  secret: ''
}
const account = { id: 'acc-1', keys: [key] }
const mounted: ReactTestRenderer[] = []

function renderPrompt() {
  const hook: { current: Prompt | null } = { current: null }
  function Harness() {
    hook.current = useAccountPasswordPrompt()
    return null
  }
  act(() => {
    mounted.push(create(createElement(Harness)))
  })
  return hook
}

function request(hook: { current: Prompt | null }) {
  const result: { value?: UnlockedSecret[] | null } = {}
  act(() => {
    void hook.current
      ?.requestAccountSecrets(account, 'sign')
      .then((secrets) => {
        result.value = secrets
      })
  })
  return result
}

describe('useAccountPasswordPrompt', () => {
  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
    useAuthStore.setState(useAuthStore.getInitialState(), true)
    jest.clearAllMocks()
  })

  it('resolves with the secrets the password unlocks and closes', async () => {
    jest
      .mocked(submitAccountPassword)
      .mockResolvedValue({ kind: 'unlocked', secrets: [{ mnemonic: 'seed' }] })
    const hook = renderPrompt()
    const result = request(hook)
    expect(hook.current?.prompt.visible).toBe(true)

    await act(async () => {
      await hook.current?.submit('Correct-Horse9')
    })

    expect(result.value).toStrictEqual([{ mnemonic: 'seed' }])
    expect(hook.current?.prompt.visible).toBe(false)
  })

  it('stays open with an error on a wrong password', async () => {
    jest.mocked(submitAccountPassword).mockResolvedValue({ kind: 'wrong' })
    const hook = renderPrompt()
    const result = request(hook)

    await act(async () => {
      await hook.current?.submit('nope')
    })

    expect(hook.current?.prompt.visible).toBe(true)
    expect(hook.current?.prompt.error).not.toBe('')
    expect(result.value).toBeUndefined()
  })

  it('shows an error and lets the user retry when checking throws', async () => {
    jest
      .mocked(submitAccountPassword)
      .mockRejectedValue(new Error('Key secret not found'))
    const hook = renderPrompt()
    request(hook)

    await act(async () => {
      await hook.current?.submit('Correct-Horse9')
    })

    expect(hook.current?.prompt.visible).toBe(true)
    expect(hook.current?.prompt.submitting).toBe(false)
    expect(hook.current?.prompt.error).not.toBe('')
  })

  it('checks a password submitted twice in one render once', async () => {
    jest.mocked(submitAccountPassword).mockResolvedValue({ kind: 'wrong' })
    const hook = renderPrompt()
    request(hook)

    await act(async () => {
      const submit = hook.current?.submit
      await Promise.all([submit?.('nope'), submit?.('nope')])
    })

    expect(submitAccountPassword).toHaveBeenCalledTimes(1)
  })

  it('ignores a result that arrives after the prompt was cancelled', async () => {
    const pendingCheck: {
      finish?: (value: { kind: 'unlocked'; secrets: UnlockedSecret[] }) => void
    } = {}
    jest.mocked(submitAccountPassword).mockReturnValue(
      new Promise((resolve) => {
        pendingCheck.finish = resolve
      })
    )
    const hook = renderPrompt()
    const first = request(hook)

    await act(async () => {
      const checking = hook.current?.submit('Correct-Horse9')
      hook.current?.cancel()
      void hook.current?.requestAccountSecrets(account, 'sign')
      pendingCheck.finish?.({ kind: 'unlocked', secrets: [] })
      await checking
    })

    expect(first.value).toBeNull()
    expect(hook.current?.prompt.visible).toBe(true)
  })

  it('leaves a deleted account even after the prompt was cancelled', async () => {
    const pendingCheck: { finish?: (value: { kind: 'deleted' }) => void } = {}
    jest.mocked(submitAccountPassword).mockReturnValue(
      new Promise((resolve) => {
        pendingCheck.finish = resolve
      })
    )
    const hook = renderPrompt()
    request(hook)

    await act(async () => {
      const checking = hook.current?.submit('wrong')
      hook.current?.cancel()
      pendingCheck.finish?.({ kind: 'deleted' })
      await checking
    })

    expect(router.replace).toHaveBeenCalledWith('/signer/bitcoin/accountList')
  })

  it('resolves null when cancelled', async () => {
    const hook = renderPrompt()
    const result = request(hook)

    await act(async () => {
      hook.current?.cancel()
      await Promise.resolve()
    })

    expect(result.value).toBeNull()
  })

  it('cancels an open prompt when the app locks', async () => {
    const hook = renderPrompt()
    const result = request(hook)

    await act(async () => {
      useAuthStore.getState().setLockTriggered(true)
      await Promise.resolve()
    })

    expect(result.value).toBeNull()
    expect(hook.current?.prompt.visible).toBe(false)
  })

  describe('lockout', () => {
    const LOCKOUT_MS = 30_000

    beforeEach(() => {
      jest.useFakeTimers()
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    async function submitIntoLockout(hook: { current: Prompt | null }) {
      jest.mocked(submitAccountPassword).mockResolvedValue({
        kind: 'locked',
        lockedUntil: Date.now() + LOCKOUT_MS
      })
      await act(async () => {
        await hook.current?.submit('wrong')
      })
    }

    it('counts the remaining time down', async () => {
      const hook = renderPrompt()
      request(hook)
      await submitIntoLockout(hook)

      expect(hook.current?.prompt.error).toContain('0:30')

      act(() => {
        jest.advanceTimersByTime(5000)
      })

      expect(hook.current?.prompt.error).toContain('0:25')
    })

    it('clears the message once the lockout is over', async () => {
      const hook = renderPrompt()
      request(hook)
      await submitIntoLockout(hook)

      act(() => {
        jest.advanceTimersByTime(LOCKOUT_MS)
      })

      expect(hook.current?.prompt.error).toBe('')
    })

    it('holds unlocking until the lockout is over', async () => {
      const hook = renderPrompt()
      request(hook)
      await submitIntoLockout(hook)

      expect(hook.current?.prompt.locked).toBe(true)

      act(() => {
        jest.advanceTimersByTime(LOCKOUT_MS)
      })

      expect(hook.current?.prompt.locked).toBe(false)
      expect(jest.getTimerCount()).toBe(0)
    })

    it('shows a running lockout when the prompt is reopened', () => {
      useAuthStore.getState().setAccountPasswordAttempt(account.id, {
        failed: 3,
        lockedUntil: Date.now() + LOCKOUT_MS
      })
      const hook = renderPrompt()
      request(hook)

      expect(hook.current?.prompt.locked).toBe(true)
      expect(hook.current?.prompt.error).toContain('0:30')

      act(() => {
        jest.advanceTimersByTime(LOCKOUT_MS)
      })

      expect(hook.current?.prompt.locked).toBe(false)
      expect(hook.current?.prompt.error).toBe('')
    })

    it('opens without a lockout once the last one has run out', () => {
      useAuthStore.getState().setAccountPasswordAttempt(account.id, {
        failed: 3,
        lockedUntil: Date.now() - 1
      })
      const hook = renderPrompt()
      request(hook)

      expect(hook.current?.prompt.locked).toBe(false)
      expect(hook.current?.prompt.error).toBe('')
    })
  })
})
