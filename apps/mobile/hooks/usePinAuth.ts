import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import type { SetStateAction } from 'react'
import { toast } from 'sonner-native'

import { DURESS_PIN_KEY, SALT_KEY } from '@/config/auth'
import { useStoredAuthMode } from '@/hooks/useStoredAuthMode'
import { useStoredPinLength } from '@/hooks/useStoredPinLength'
import { t } from '@/locales'
import { getItem } from '@/storage/encrypted'
import { useAuthStore } from '@/store/auth'
import { loadAuthenticatedSession } from '@/utils/authenticatedSession'
import { emptyPin, getPin, normalizeAppPassword } from '@/utils/pin'
import { getPinGate, isPinAttemptsExhausted } from '@/utils/pinGate'
import {
  applyPendingPinKdfCommit,
  derivePinDigest,
  getStoredKdfConfig,
  pinMatchesDuressDigest,
  safeEqualHex
} from '@/utils/pinKdf'
import { applyPendingPinRekey } from '@/utils/pinRekey'
import { finalizePinAuthSuccess, promoteDuressPin } from '@/utils/pinUnlock'
import {
  isDuressPinRemoved,
  secureWipeAfterMaxPinTries,
  secureWipeAllWalletData
} from '@/utils/secureWipe'

type PinAuthResult = 'error' | 'duress' | 'fail' | 'success'

type UsePinAuthProps = {
  onSuccess: () => void | Promise<void>
  onFail?: () => void
  onTriesOver?: () => void
  maxTries?: number
}

function applyPinUpdate(update: SetStateAction<string[]>, current: string[]) {
  return typeof update === 'function' ? update(current) : update
}

// Unlocks the app into the (now wiped) wallet after a duress PIN.
async function unlockAfterDuress() {
  try {
    await loadAuthenticatedSession()
  } catch {
    // Proceeding to the wiped root screen must not reveal duress failure.
  }
  const { setLockTriggered, setJustUnlocked, resetPinTries } =
    useAuthStore.getState()
  setLockTriggered(false)
  setJustUnlocked(true)
  resetPinTries()
  // An in-app PIN prompt sits on a stack of the wiped account's screens. The
  // root /unlock has nothing to dismiss, and dismissAll() there only warns.
  if (router.canDismiss()) {
    router.dismissAll()
  }
  router.replace('/')
}

async function checkPin(
  inputPin: string,
  duressPinEnabled: boolean,
  onSuccess: () => void | Promise<void>
): Promise<PinAuthResult> {
  await applyPendingPinKdfCommit()
  // A re-key that cannot finish now is retried on the next check; failing
  // here would make every unlock an error and lock the user out for good.
  await applyPendingPinRekey().catch(() => undefined)

  const hashedPin = await getPin()
  const hashedDuressPin = await getItem(DURESS_PIN_KEY)
  const salt = await getItem(SALT_KEY)
  if (!hashedPin || !salt) {
    return 'error'
  }

  if (
    duressPinEnabled &&
    hashedDuressPin &&
    (await pinMatchesDuressDigest(inputPin, hashedDuressPin))
  ) {
    try {
      await secureWipeAllWalletData()
    } catch {
      // Duress wipe is best-effort; always proceed to unlock the app.
    }
    try {
      if (await isDuressPinRemoved()) {
        await promoteDuressPin(inputPin)
      }
    } catch {
      // Same as the wipe: a failure must not reveal the duress unlock.
    }
    return 'duress'
  }

  const mainKdf = await getStoredKdfConfig()
  const hashedInput = await derivePinDigest(inputPin, salt, mainKdf)

  if (!safeEqualHex(hashedInput, hashedPin)) {
    return 'fail'
  }

  useAuthStore.getState().resetPinTries()
  await finalizePinAuthSuccess(inputPin, salt, hashedPin, onSuccess)
  return 'success'
}

// Core PIN verification orchestration. Kept free of component state so it can
// be tested directly. The duress branch wipes wallet data and the success
// branch finalizes the unlock; navigation is left to the caller. Never throws:
// any storage or KDF failure resolves to 'error' so the caller cannot get stuck
// verifying.
async function verifyPin(
  inputPin: string,
  duressPinEnabled: boolean,
  onSuccess: () => void | Promise<void>
): Promise<PinAuthResult> {
  try {
    return await checkPin(inputPin, duressPinEnabled, onSuccess)
  } catch {
    return 'error'
  }
}

function usePinAuth({
  onSuccess,
  onFail,
  onTriesOver,
  maxTries
}: UsePinAuthProps) {
  const authMode = useStoredAuthMode()
  const pinLength = useStoredPinLength()
  const [enteredPin, setEnteredPin] = useState<string[] | null>(null)
  const [password, setPassword] = useState('')
  const [tries, setTries] = useState(0)
  const [verifying, setVerifying] = useState(false)
  const verifyingRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const pin =
    enteredPin ?? (pinLength === undefined ? null : emptyPin(pinLength))

  function setPin(update: SetStateAction<string[]>) {
    if (pinLength === undefined || verifyingRef.current) {
      return
    }
    setEnteredPin((current) =>
      applyPinUpdate(update, current ?? emptyPin(pinLength))
    )
  }

  function setPasswordValue(value: string) {
    if (verifyingRef.current) {
      return
    }
    setPassword(value)
  }

  function finishVerifying() {
    setEnteredPin(null)
    setPassword('')
    verifyingRef.current = false
    setVerifying(false)
  }

  // Every prompt counts against the persisted tries, so closing a prompt or
  // restarting the app cannot reset them. The pad stays disabled while the
  // wipe after the last try runs.
  async function wipeAfterMaxTries() {
    const wiped = await secureWipeAfterMaxPinTries()
    if (!wiped) {
      toast.error(t('auth.wipeFailed'))
      finishVerifying()
      return
    }
    if (router.canDismiss()) {
      router.dismissAll()
    }
    router.replace('/')
  }

  async function handleFailedAttempt() {
    setEnteredPin(null)
    setPassword('')

    const newTries = tries + 1
    setTries(newTries)
    if (maxTries && newTries >= maxTries && onTriesOver) {
      onTriesOver()
    }

    const attempts = useAuthStore.getState().incrementPinTries()
    if (!isPinAttemptsExhausted(attempts)) {
      finishVerifying()
      onFail?.()
      return
    }
    await wipeAfterMaxTries()
  }

  async function handleFillEnded(inputPin: string) {
    if (verifyingRef.current) {
      return
    }
    verifyingRef.current = true
    setVerifying(true)
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0)
    })

    const gate = getPinGate()
    if (gate === 'exhausted') {
      await wipeAfterMaxTries()
      return
    }
    if (gate === 'locked') {
      finishVerifying()
      return
    }

    // checkPin resets the persisted tries as soon as the PIN matches.
    const { duressPinEnabled } = useAuthStore.getState()
    // The check takes a moment, and closing the prompt meanwhile cancels what
    // it was for.
    const result = await verifyPin(inputPin, duressPinEnabled, async () => {
      if (!mountedRef.current) {
        return
      }
      setTries(0)
      await onSuccess()
    })

    // Like a real unlock, the pad stays on "unlocking" while navigation ends.
    if (result === 'duress') {
      setTries(0)
      await unlockAfterDuress()
      return
    }

    if (result === 'error') {
      finishVerifying()
      toast.error(t('auth.pinRetrieveFailed'))
      return
    }

    if (result === 'fail') {
      await handleFailedAttempt()
      return
    }

    // Keep verifying true on success so the PIN pad never flashes back empty
    // while navigation or modal dismissal finishes.
    setTries(0)
  }

  function handlePasswordSubmit() {
    if (!password) {
      return
    }
    void handleFillEnded(normalizeAppPassword(password))
  }

  return {
    authMode,
    handleFillEnded,
    handlePasswordSubmit,
    password,
    pin,
    setPassword: setPasswordValue,
    setPin,
    verifying
  }
}

export { type UsePinAuthProps, usePinAuth, verifyPin }
