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
})
