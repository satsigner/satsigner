import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { router } from 'expo-router'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'
import { toast } from 'sonner-native'

import {
  AUTH_MODE_KEY,
  DURESS_PIN_KEY,
  PIN_LENGTH_KEY,
  PIN_LOCKOUT_FREE_FAILURES,
  PIN_SIZE,
  SALT_KEY
} from '@/config/auth'
import { usePinAuth, verifyPin } from '@/hooks/usePinAuth'
import { getItem } from '@/storage/encrypted'
import { useAuthStore } from '@/store/auth'
import { loadAuthenticatedSession } from '@/utils/authenticatedSession'
import { emptyPin, getPin } from '@/utils/pin'
import {
  applyPendingPinKdfCommit,
  derivePinDigest,
  getStoredKdfConfig,
  LEGACY_KDF_CONFIG,
  pinMatchesDuressDigest,
  safeEqualHex
} from '@/utils/pinKdf'
import { finalizePinAuthSuccess, promoteDuressPin } from '@/utils/pinUnlock'
import {
  isDuressPinRemoved,
  secureWipeAfterMaxPinTries,
  secureWipeAllWalletData
} from '@/utils/secureWipe'

jest.mock<typeof import('expo-router')>('expo-router', () => ({
  router: { canDismiss: jest.fn(), dismissAll: jest.fn(), replace: jest.fn() }
}))
jest.mock<typeof import('@/storage/encrypted')>('@/storage/encrypted', () => ({
  ...jest.requireActual<typeof import('@/storage/encrypted')>(
    '@/storage/encrypted'
  ),
  getItem: jest.fn()
}))
jest.mock<typeof import('@/utils/pin')>('@/utils/pin', () => ({
  ...jest.requireActual<typeof import('@/utils/pin')>('@/utils/pin'),
  getPin: jest.fn()
}))
jest.mock<typeof import('@/utils/pinKdf')>('@/utils/pinKdf', () => ({
  ...jest.requireActual<typeof import('@/utils/pinKdf')>('@/utils/pinKdf'),
  applyPendingPinKdfCommit: jest.fn(),
  derivePinDigest: jest.fn(),
  getStoredKdfConfig: jest.fn(),
  pinMatchesDuressDigest: jest.fn(),
  safeEqualHex: jest.fn()
}))
jest.mock<typeof import('@/utils/pinUnlock')>('@/utils/pinUnlock', () => ({
  ...jest.requireActual<typeof import('@/utils/pinUnlock')>(
    '@/utils/pinUnlock'
  ),
  finalizePinAuthSuccess: jest.fn(),
  promoteDuressPin: jest.fn()
}))
jest.mock<typeof import('@/utils/secureWipe')>('@/utils/secureWipe', () => ({
  ...jest.requireActual<typeof import('@/utils/secureWipe')>(
    '@/utils/secureWipe'
  ),
  isDuressPinRemoved: jest.fn(),
  secureWipeAfterMaxPinTries: jest.fn(),
  secureWipeAllWalletData: jest.fn()
}))
jest.mock<typeof import('@/utils/authenticatedSession')>(
  '@/utils/authenticatedSession',
  () => ({ loadAuthenticatedSession: jest.fn() })
)

const mock = {
  applyPendingPinKdfCommit: jest.mocked(applyPendingPinKdfCommit),
  derivePinDigest: jest.mocked(derivePinDigest),
  finalizePinAuthSuccess: jest.mocked(finalizePinAuthSuccess),
  getItem: jest.mocked(getItem),
  getPin: jest.mocked(getPin),
  getStoredKdfConfig: jest.mocked(getStoredKdfConfig),
  isDuressPinRemoved: jest.mocked(isDuressPinRemoved),
  loadAuthenticatedSession: jest.mocked(loadAuthenticatedSession),
  pinMatchesDuressDigest: jest.mocked(pinMatchesDuressDigest),
  promoteDuressPin: jest.mocked(promoteDuressPin),
  safeEqualHex: jest.mocked(safeEqualHex),
  secureWipeAfterMaxPinTries: jest.mocked(secureWipeAfterMaxPinTries),
  secureWipeAllWalletData: jest.mocked(secureWipeAllWalletData)
}

// getItem is keyed: DURESS_PIN_KEY -> duress digest, SALT_KEY -> salt.
function stubStorage({
  duress,
  salt
}: {
  duress: string | null
  salt: string | null
}) {
  mock.getItem.mockImplementation((key: string) => {
    if (key === DURESS_PIN_KEY) {
      return Promise.resolve(duress)
    }
    if (key === SALT_KEY) {
      return Promise.resolve(salt)
    }
    return Promise.resolve(null)
  })
}

describe('verifyPin', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mock.applyPendingPinKdfCommit.mockResolvedValue(undefined)
    mock.getPin.mockResolvedValue('hashed-real-pin')
    mock.getStoredKdfConfig.mockResolvedValue(LEGACY_KDF_CONFIG)
    mock.pinMatchesDuressDigest.mockResolvedValue(false)
    mock.derivePinDigest.mockResolvedValue('hashed-input')
    mock.secureWipeAllWalletData.mockResolvedValue(undefined)
    mock.isDuressPinRemoved.mockResolvedValue(false)
    mock.finalizePinAuthSuccess.mockResolvedValue(undefined)
    mock.promoteDuressPin.mockResolvedValue(undefined)
    stubStorage({ duress: 'hashed-duress-pin', salt: 'salt' })
  })

  it('returns error when the KDF commit fails', async () => {
    mock.applyPendingPinKdfCommit.mockRejectedValue(new Error('boom'))
    await expect(verifyPin('1234', false, jest.fn())).resolves.toBe('error')
  })

  it('returns error when the stored salt is missing', async () => {
    stubStorage({ duress: null, salt: null })
    await expect(verifyPin('1234', false, jest.fn())).resolves.toBe('error')
  })

  it('returns error when the stored PIN is missing', async () => {
    mock.getPin.mockRejectedValue(new Error('PIN unavailable'))
    await expect(verifyPin('1234', false, jest.fn())).resolves.toBe('error')
    expect(mock.derivePinDigest).not.toHaveBeenCalled()
  })

  it('returns error when reading secure storage throws', async () => {
    mock.getItem.mockRejectedValue(new Error('keystore unavailable'))
    await expect(verifyPin('1234', true, jest.fn())).resolves.toBe('error')
  })

  it('returns error when deriving the input digest throws', async () => {
    mock.derivePinDigest.mockRejectedValue(new Error('No usable PIN KDF'))
    await expect(verifyPin('1234', true, jest.fn())).resolves.toBe('error')
  })

  it('wipes wallet data and returns duress on a duress PIN', async () => {
    mock.pinMatchesDuressDigest.mockResolvedValue(true)
    mock.isDuressPinRemoved.mockResolvedValue(true)
    const onSuccess = jest.fn()

    const result = await verifyPin('0000', true, onSuccess)

    expect(result).toBe('duress')
    expect(mock.secureWipeAllWalletData).toHaveBeenCalledTimes(1)
    expect(mock.promoteDuressPin).toHaveBeenCalledWith('0000')
    expect(mock.loadAuthenticatedSession).not.toHaveBeenCalled()
    expect(router.replace).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(mock.derivePinDigest).not.toHaveBeenCalled()
  })

  it('still returns duress when the wipe throws (best-effort)', async () => {
    mock.pinMatchesDuressDigest.mockResolvedValue(true)
    mock.secureWipeAllWalletData.mockRejectedValue(new Error('wipe failed'))

    const result = await verifyPin('0000', true, jest.fn())

    expect(result).toBe('duress')
    expect(mock.promoteDuressPin).not.toHaveBeenCalled()
  })

  it('still returns duress when promoting the duress PIN throws', async () => {
    mock.pinMatchesDuressDigest.mockResolvedValue(true)
    mock.isDuressPinRemoved.mockResolvedValue(true)
    mock.promoteDuressPin.mockRejectedValue(new Error('keystore unavailable'))

    await expect(verifyPin('0000', true, jest.fn())).resolves.toBe('duress')
  })

  it('does not treat the duress PIN as duress when the feature is disabled', async () => {
    mock.pinMatchesDuressDigest.mockResolvedValue(true)
    mock.safeEqualHex.mockReturnValue(false)

    const result = await verifyPin('0000', false, jest.fn())

    expect(result).toBe('fail')
    expect(mock.pinMatchesDuressDigest).not.toHaveBeenCalled()
    expect(mock.secureWipeAllWalletData).not.toHaveBeenCalled()
  })

  it('returns fail on a wrong PIN', async () => {
    mock.pinMatchesDuressDigest.mockResolvedValue(false)
    mock.derivePinDigest.mockResolvedValue('hashed-input')
    mock.safeEqualHex.mockReturnValue(false)

    await expect(verifyPin('9999', true, jest.fn())).resolves.toBe('fail')
    expect(mock.secureWipeAllWalletData).not.toHaveBeenCalled()
  })

  it('finalizes the unlock and returns success on the correct PIN', async () => {
    mock.pinMatchesDuressDigest.mockResolvedValue(false)
    mock.derivePinDigest.mockResolvedValue('hashed-real-pin')
    mock.safeEqualHex.mockReturnValue(true)
    mock.finalizePinAuthSuccess.mockResolvedValue(undefined)
    const onSuccess = jest.fn()

    const result = await verifyPin('1234', true, onSuccess)

    expect(result).toBe('success')
    expect(mock.finalizePinAuthSuccess).toHaveBeenCalledWith(
      '1234',
      'salt',
      'hashed-real-pin',
      onSuccess
    )
  })

  it('returns error when finalizing the unlock throws', async () => {
    mock.pinMatchesDuressDigest.mockResolvedValue(false)
    mock.derivePinDigest.mockResolvedValue('hashed-real-pin')
    mock.safeEqualHex.mockReturnValue(true)
    mock.finalizePinAuthSuccess.mockRejectedValue(new Error('fail'))

    await expect(verifyPin('1234', true, jest.fn())).resolves.toBe('error')
  })
})

type PinAuth = ReturnType<typeof usePinAuth>

// Renderers mounted by renderPinAuth, unmounted after each test.
const mounted: ReactTestRenderer[] = []

// Renders usePinAuth in a throwaway component and exposes its latest return.
async function renderPinAuth(props: Parameters<typeof usePinAuth>[0]) {
  const hook: { current: PinAuth | null } = { current: null }
  function Harness() {
    hook.current = usePinAuth(props)
    return null
  }
  const queryClient = new QueryClient()
  await act(async () => {
    mounted.push(
      create(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(Harness)
        )
      )
    )
  })
  // Let the stored PIN length query resolve and notify the harness.
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
  })
  return hook
}

// Fills the PIN state like SSPinInput does, then submits it.
async function enterPin(hook: { current: PinAuth | null }, pin: string) {
  act(() => {
    hook.current?.setPin([...pin])
  })
  await act(async () => {
    await hook.current?.handleFillEnded(pin)
  })
}

describe('usePinAuth', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mock.applyPendingPinKdfCommit.mockResolvedValue(undefined)
    mock.getPin.mockResolvedValue('hashed-real-pin')
    mock.getStoredKdfConfig.mockResolvedValue(LEGACY_KDF_CONFIG)
    mock.pinMatchesDuressDigest.mockResolvedValue(false)
    mock.derivePinDigest.mockResolvedValue('hashed-input')
    mock.safeEqualHex.mockReturnValue(false)
    mock.secureWipeAllWalletData.mockResolvedValue(undefined)
    mock.isDuressPinRemoved.mockResolvedValue(false)
    mock.finalizePinAuthSuccess.mockResolvedValue(undefined)
    mock.promoteDuressPin.mockResolvedValue(undefined)
    mock.secureWipeAfterMaxPinTries.mockResolvedValue(true)
    stubStorage({ duress: 'hashed-duress-pin', salt: 'salt' })
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
    useAuthStore.setState(useAuthStore.getInitialState(), true)
  })

  it('loads an empty PIN of the default length', async () => {
    const hook = await renderPinAuth({ onSuccess: jest.fn() })
    expect(hook.current?.pin).toStrictEqual(emptyPin(PIN_SIZE))
  })

  it('loads an empty PIN of the stored length', async () => {
    mock.getItem.mockImplementation((key: string) =>
      Promise.resolve(key === PIN_LENGTH_KEY ? '6' : null)
    )
    const hook = await renderPinAuth({ onSuccess: jest.fn() })
    expect(hook.current?.pin).toStrictEqual(emptyPin(6))
  })

  it('counts wrong PINs in the persisted tries and calls onTriesOver at maxTries', async () => {
    const onTriesOver = jest.fn()
    const onFail = jest.fn()
    const hook = await renderPinAuth({
      maxTries: 2,
      onFail,
      onSuccess: jest.fn(),
      onTriesOver
    })

    await enterPin(hook, '9999')
    expect(useAuthStore.getState().pinTries).toBe(1)
    expect(onFail).toHaveBeenCalledTimes(1)
    expect(onTriesOver).not.toHaveBeenCalled()
    expect(hook.current?.verifying).toBe(false)
    expect(hook.current?.pin).toStrictEqual(emptyPin(PIN_SIZE))

    await enterPin(hook, '9999')
    expect(useAuthStore.getState().pinTries).toBe(2)
    expect(onFail).toHaveBeenCalledTimes(2)
    expect(onTriesOver).toHaveBeenCalledTimes(1)
  })

  it('does not call onFail and stays verifying on success or duress PIN', async () => {
    const onFail = jest.fn()
    mock.safeEqualHex.mockReturnValue(true)
    const successHook = await renderPinAuth({ onFail, onSuccess: jest.fn() })

    await enterPin(successHook, '1234')
    expect(onFail).not.toHaveBeenCalled()
    expect(successHook.current?.verifying).toBe(true)

    useAuthStore.setState({ duressPinEnabled: true })
    mock.pinMatchesDuressDigest.mockResolvedValue(true)
    const duressHook = await renderPinAuth({ onFail, onSuccess: jest.fn() })
    await enterPin(duressHook, '0000')
    expect(onFail).not.toHaveBeenCalled()
    expect(duressHook.current?.verifying).toBe(true)
  })

  it('does nothing with a correct PIN once the prompt is closed', async () => {
    mock.safeEqualHex.mockReturnValue(true)
    mock.finalizePinAuthSuccess.mockImplementation(
      async (_pin, _salt, _digest, onSuccess) => {
        await onSuccess()
      }
    )
    const digest = { resolve: (_digest: string) => {} }
    mock.derivePinDigest.mockReturnValue(
      new Promise((resolve) => {
        digest.resolve = resolve
      })
    )
    const onSuccess = jest.fn()
    const hook = await renderPinAuth({ onSuccess })
    const { current } = hook
    const checked = current?.handleFillEnded('1234')
    act(() => mounted.pop()?.unmount())
    digest.resolve('hashed-input')
    await checked

    expect(mock.finalizePinAuthSuccess).toHaveBeenCalledTimes(1)
    expect(onSuccess).not.toHaveBeenCalled()
  })

  it('keeps showing the unlock in progress while a duress unlock runs', async () => {
    useAuthStore.setState({ duressPinEnabled: true })
    mock.pinMatchesDuressDigest.mockResolvedValue(true)
    mock.loadAuthenticatedSession.mockReturnValueOnce(
      new Promise<never>(jest.fn())
    )
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    await act(async () => {
      void hook.current?.handleFillEnded('0000')
      await new Promise((resolve) => {
        setTimeout(resolve, 10)
      })
    })

    expect(mock.secureWipeAllWalletData).toHaveBeenCalledTimes(1)
    expect(hook.current?.verifying).toBe(true)
  })

  it('keeps counting across prompts so reopening one cannot reset the tries', async () => {
    const first = await renderPinAuth({ maxTries: 3, onSuccess: jest.fn() })
    await enterPin(first, '9999')
    const second = await renderPinAuth({ maxTries: 3, onSuccess: jest.fn() })
    await enterPin(second, '9999')

    expect(useAuthStore.getState().pinTries).toBe(2)
  })

  it('resets the persisted tries after the correct PIN', async () => {
    useAuthStore.setState({ pinTries: 3 })
    mock.safeEqualHex.mockReturnValue(true)
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    await enterPin(hook, '1234')

    expect(useAuthStore.getState().pinTries).toBe(0)
  })

  it('wipes and navigates home after the last persisted try', async () => {
    jest.mocked(router.canDismiss).mockReturnValue(true)
    useAuthStore.setState({ pinMaxTries: 3, pinTries: 2 })
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    await enterPin(hook, '9999')

    expect(mock.secureWipeAfterMaxPinTries).toHaveBeenCalledTimes(1)
    expect(router.dismissAll).toHaveBeenCalledTimes(1)
    expect(router.replace).toHaveBeenCalledWith('/')
  })

  it('keeps the pad disabled until the wipe after the last try settles', async () => {
    useAuthStore.setState({ pinMaxTries: 1, pinTries: 0 })
    const wipeGate: { open?: (wiped: boolean) => void } = {}
    const wipeStarted: { resolve?: () => void } = {}
    const onWipeStarted = new Promise<void>((resolve) => {
      wipeStarted.resolve = resolve
    })
    const wipeResult = new Promise<boolean>((resolve) => {
      wipeGate.open = resolve
    })
    mock.secureWipeAfterMaxPinTries.mockImplementation(() => {
      wipeStarted.resolve?.()
      return wipeResult
    })
    const hook = await renderPinAuth({ onSuccess: jest.fn() })
    act(() => {
      hook.current?.setPin([...'9999'])
    })

    const submission: { done?: Promise<void> } = {}
    await act(async () => {
      submission.done = hook.current?.handleFillEnded('9999')
      await onWipeStarted
    })
    expect(hook.current?.verifying).toBe(true)

    await act(async () => {
      wipeGate.open?.(false)
      await submission.done
    })
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(hook.current?.verifying).toBe(false)
  })

  it('only retries the wipe once the tries are exhausted', async () => {
    useAuthStore.setState({ pinMaxTries: 3, pinTries: 3 })
    mock.secureWipeAfterMaxPinTries.mockResolvedValue(false)
    mock.safeEqualHex.mockReturnValue(true)
    const onSuccess = jest.fn()
    const hook = await renderPinAuth({ onSuccess })

    await enterPin(hook, '1234')

    expect(mock.secureWipeAfterMaxPinTries).toHaveBeenCalledTimes(1)
    expect(mock.derivePinDigest).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(hook.current?.verifying).toBe(false)
  })

  it('never wipes past the limit under the unlimited policy', async () => {
    useAuthStore.setState({
      pinMaxTries: 3,
      pinTries: 2,
      pinTriesPolicy: 'unlimited'
    })
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    await enterPin(hook, '9999')
    await enterPin(hook, '9999')

    expect(useAuthStore.getState().pinTries).toBe(4)
    expect(mock.secureWipeAfterMaxPinTries).not.toHaveBeenCalled()
    expect(hook.current?.verifying).toBe(false)
  })

  it('locks the pad after the free failures under the unlimited policy', async () => {
    useAuthStore.setState({
      pinTries: PIN_LOCKOUT_FREE_FAILURES,
      pinTriesPolicy: 'unlimited'
    })
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    await enterPin(hook, '9999')

    expect(useAuthStore.getState().pinLockedUntil).toBeGreaterThan(Date.now())
  })

  it('checks no PIN while the lockout runs', async () => {
    useAuthStore.setState({
      pinLockedUntil: Date.now() + 60_000,
      pinTriesPolicy: 'unlimited'
    })
    mock.safeEqualHex.mockReturnValue(true)
    const onSuccess = jest.fn()
    const hook = await renderPinAuth({ onSuccess })

    await enterPin(hook, '1234')

    expect(mock.derivePinDigest).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(useAuthStore.getState().pinTries).toBe(0)
    expect(hook.current?.verifying).toBe(false)
  })

  it('checks the next PIN once the lockout has passed', async () => {
    useAuthStore.setState({
      pinLockedUntil: Date.now() + 60_000,
      pinTriesPolicy: 'unlimited'
    })
    mock.safeEqualHex.mockReturnValue(true)
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    await enterPin(hook, '1234')
    useAuthStore.setState({ pinLockedUntil: Date.now() - 1 })
    await enterPin(hook, '1234')

    expect(mock.derivePinDigest).toHaveBeenCalledTimes(1)
    expect(mock.finalizePinAuthSuccess).toHaveBeenCalledTimes(1)
  })

  it('clears the lockout after the correct PIN', async () => {
    useAuthStore.setState({
      pinLockedUntil: Date.now() - 1,
      pinTries: 8,
      pinTriesPolicy: 'unlimited'
    })
    mock.safeEqualHex.mockReturnValue(true)
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    await enterPin(hook, '1234')

    expect(useAuthStore.getState().pinTries).toBe(0)
    expect(useAuthStore.getState().pinLockedUntil).toBe(0)
  })

  it('never calls onTriesOver without maxTries', async () => {
    const onTriesOver = jest.fn()
    const hook = await renderPinAuth({ onSuccess: jest.fn(), onTriesOver })

    await enterPin(hook, '9999')
    await enterPin(hook, '9999')

    expect(onTriesOver).not.toHaveBeenCalled()
  })

  it('shows an error toast, clears the PIN and does not count a try on error', async () => {
    mock.applyPendingPinKdfCommit.mockRejectedValue(new Error('boom'))
    const onTriesOver = jest.fn()
    const hook = await renderPinAuth({
      maxTries: 1,
      onSuccess: jest.fn(),
      onTriesOver
    })

    await enterPin(hook, '1234')

    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().pinTries).toBe(0)
    expect(onTriesOver).not.toHaveBeenCalled()
    expect(hook.current?.verifying).toBe(false)
    // A full PIN would remount SSPinInput and re-fire onFillEnded forever.
    expect(hook.current?.pin).toStrictEqual(emptyPin(PIN_SIZE))
  })

  it('shows an error toast when onSuccess rejects after a matching PIN', async () => {
    mock.safeEqualHex.mockReturnValue(true)
    mock.finalizePinAuthSuccess.mockImplementation(
      async (_pin, _salt, _hash, onSuccess) => {
        await onSuccess()
      }
    )
    const hook = await renderPinAuth({
      onSuccess: jest.fn().mockRejectedValue(new Error('unlock failed'))
    })

    await enterPin(hook, '1234')

    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().pinTries).toBe(0)
    expect(hook.current?.verifying).toBe(false)
    expect(hook.current?.pin).toStrictEqual(emptyPin(PIN_SIZE))
  })

  it('stops verifying when the stored KDF config cannot be read', async () => {
    mock.getStoredKdfConfig.mockRejectedValue(new Error('No usable PIN KDF'))
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    await enterPin(hook, '1234')

    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(hook.current?.verifying).toBe(false)
  })

  it('unlocks and navigates home on a duress PIN', async () => {
    jest.mocked(router.canDismiss).mockReturnValue(false)
    useAuthStore.setState({ duressPinEnabled: true, lockTriggered: true })
    mock.pinMatchesDuressDigest.mockResolvedValue(true)
    mock.isDuressPinRemoved.mockResolvedValue(true)
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    await enterPin(hook, '0000')

    expect(mock.secureWipeAllWalletData).toHaveBeenCalledTimes(1)
    expect(mock.loadAuthenticatedSession).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().justUnlocked).toBe(true)
    expect(useAuthStore.getState().lockTriggered).toBe(false)
    expect(router.dismissAll).not.toHaveBeenCalled()
    expect(router.replace).toHaveBeenCalledWith('/')
  })

  it('loads password auth mode and verifies submitted passwords', async () => {
    mock.getItem.mockImplementation((key: string) => {
      if (key === AUTH_MODE_KEY) {
        return Promise.resolve('password')
      }
      if (key === SALT_KEY) {
        return Promise.resolve('salt')
      }
      return Promise.resolve(null)
    })
    mock.safeEqualHex.mockReturnValue(true)
    const onSuccess = jest.fn()
    const hook = await renderPinAuth({ onSuccess })

    expect(hook.current?.authMode).toBe('password')

    act(() => {
      hook.current?.setPassword('my-secret-pass')
    })
    expect(hook.current?.password).toBe('my-secret-pass')

    await act(async () => {
      hook.current?.handlePasswordSubmit()
      await new Promise((resolve) => {
        setTimeout(resolve, 10)
      })
    })

    expect(mock.derivePinDigest).toHaveBeenCalledWith(
      'my-secret-pass',
      'salt',
      LEGACY_KDF_CONFIG
    )
    expect(mock.finalizePinAuthSuccess).toHaveBeenCalledTimes(1)
  })

  it('verifies the normalized form of a submitted password', async () => {
    mock.getItem.mockImplementation((key: string) => {
      if (key === AUTH_MODE_KEY) {
        return Promise.resolve('password')
      }
      if (key === SALT_KEY) {
        return Promise.resolve('salt')
      }
      return Promise.resolve(null)
    })
    mock.safeEqualHex.mockReturnValue(true)
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    act(() => {
      hook.current?.setPassword('Café-2024')
    })
    await act(async () => {
      hook.current?.handlePasswordSubmit()
      await new Promise((resolve) => {
        setTimeout(resolve, 10)
      })
    })

    expect(mock.derivePinDigest).toHaveBeenCalledWith(
      'Café-2024',
      'salt',
      LEGACY_KDF_CONFIG
    )
  })

  it('clears password on a wrong password attempt', async () => {
    mock.getItem.mockImplementation((key: string) => {
      if (key === AUTH_MODE_KEY) {
        return Promise.resolve('password')
      }
      if (key === SALT_KEY) {
        return Promise.resolve('salt')
      }
      return Promise.resolve(null)
    })
    mock.safeEqualHex.mockReturnValue(false)
    const onFail = jest.fn()
    const hook = await renderPinAuth({ onFail, onSuccess: jest.fn() })

    act(() => {
      hook.current?.setPassword('wrong-pass')
    })
    await act(async () => {
      hook.current?.handlePasswordSubmit()
      await new Promise((resolve) => {
        setTimeout(resolve, 10)
      })
    })

    expect(onFail).toHaveBeenCalledTimes(1)
    expect(hook.current?.password).toBe('')
    expect(useAuthStore.getState().pinTries).toBe(1)
  })

  it('clears the screen stack on a duress PIN entered in the app', async () => {
    jest.mocked(router.canDismiss).mockReturnValue(true)
    useAuthStore.setState({ duressPinEnabled: true, lockTriggered: false })
    mock.pinMatchesDuressDigest.mockResolvedValue(true)
    mock.isDuressPinRemoved.mockResolvedValue(true)
    const hook = await renderPinAuth({ onSuccess: jest.fn() })

    await enterPin(hook, '0000')

    expect(mock.secureWipeAllWalletData).toHaveBeenCalledTimes(1)
    expect(router.dismissAll).toHaveBeenCalledTimes(1)
    expect(router.replace).toHaveBeenCalledWith('/')
  })
})
