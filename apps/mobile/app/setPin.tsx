import { useQueryClient } from '@tanstack/react-query'
import { Redirect, useRouter } from 'expo-router'
import React, { useRef, useState } from 'react'
import { Pressable } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { SSIconCheckCircleThin } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSPasswordInput from '@/components/SSPasswordInput'
import SSPinInput from '@/components/SSPinInput'
import SSText from '@/components/SSText'
import {
  APP_PASSWORD_MIN_LENGTH,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  PIN_SIZE
} from '@/config/auth'
import { useAnimatedShake } from '@/hooks/useAnimatedShake'
import { useAuthHydrated } from '@/hooks/useAuthHydrated'
import { usePinTriesFeedback } from '@/hooks/usePinTriesFeedback'
import useReEncryptAccounts from '@/hooks/useReEncryptAccounts'
import {
  STORED_AUTH_MODE_QUERY_KEY,
  useStoredAuthMode
} from '@/hooks/useStoredAuthMode'
import {
  STORED_PIN_LENGTH_QUERY_KEY,
  useStoredPinLength
} from '@/hooks/useStoredPinLength'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAuthStore } from '@/store/auth'
import { useSettingsStore } from '@/store/settings'
import { Colors, Layout, Sizes } from '@/styles'
import { error as errorColor, warning } from '@/styles/colors'
import { emptyPin, isValidAppPassword, normalizeAppPassword } from '@/utils/pin'
import type { AuthMode } from '@/utils/pin'
import { toPinAttempts } from '@/utils/pinAttempts'
import { changePinOrFail } from '@/utils/pinChange'
import { getPinGate, isPinAttemptsExhausted } from '@/utils/pinGate'
import { getPinSetupStart, isPinSetupLocked } from '@/utils/pinSetup'
import type { PinSetupStart } from '@/utils/pinSetup'
import { secureWipeAfterMaxPinTries } from '@/utils/secureWipe'

// 'done' is terminal: the new credential is committed, so no input may be offered.
type Stage = 'verify' | 'set' | 're-enter' | 'done'

type PinChangeNotice = 'duressCleared' | 'duressClearFailed'

const BOTTOM_ACTIONS_MIN_HEIGHT = Sizes.button.height * 2 + Layout.vStack.gap.md
const SINGLE_ACTION_MIN_HEIGHT = Sizes.button.height
const AUTH_MODES: readonly AuthMode[] = ['pin', 'password']

type SetPinFormProps = {
  initialAuthMode: AuthMode
  initialPinLength: number
  start: PinSetupStart
}

export default function SetPin() {
  const hydrated = useAuthHydrated()
  const [firstTime, lockTriggered, requirePinMigration, requiresAuth, skipPin] =
    useAuthStore(
      useShallow((state) => [
        state.firstTime,
        state.lockTriggered,
        state.requirePinMigration,
        state.requiresAuth,
        state.skipPin
      ])
    )
  const storedPinLength = useStoredPinLength()
  const storedAuthMode = useStoredAuthMode()
  // Latch the resolved initial form props once hydrated so post-commit auth
  // flag updates inside SetPinForm cannot unmount the form mid-flow (e.g.
  // while displaying a duress-cleared notice).
  const [latchedFormProps, setLatchedFormProps] =
    useState<SetPinFormProps | null>(null)
  if (!hydrated) {
    return null
  }
  if (isPinSetupLocked({ firstTime, lockTriggered, requiresAuth, skipPin })) {
    return <Redirect href="/unlock" />
  }
  if (latchedFormProps) {
    return <SetPinForm {...latchedFormProps} />
  }
  const start = getPinSetupStart({ firstTime, requirePinMigration, skipPin })
  // The current PIN can only be typed at its stored length and auth mode.
  const initialPinLength = start.stage === 'verify' ? storedPinLength : PIN_SIZE
  const initialAuthMode = start.stage === 'verify' ? storedAuthMode : 'pin'
  if (initialPinLength === undefined || initialAuthMode === undefined) {
    return null
  }
  const formProps = { initialAuthMode, initialPinLength, start }
  setLatchedFormProps(formProps)
  return <SetPinForm {...formProps} />
}

function SetPinForm({
  initialAuthMode,
  initialPinLength,
  start
}: SetPinFormProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const insets = useSafeAreaInsets()

  const [
    setFirstTime,
    setRequiresAuth,
    setLockTriggered,
    setSkipPin,
    enableDevSkipPin,
    validatePin,
    setRequirePinMigration,
    incrementPinTries,
    resetPinTries
  ] = useAuthStore(
    useShallow((state) => [
      state.setFirstTime,
      state.setRequiresAuth,
      state.setLockTriggered,
      state.setSkipPin,
      state.enableDevSkipPin,
      state.validatePin,
      state.setRequirePinMigration,
      state.incrementPinTries,
      state.resetPinTries
    ])
  )
  const showWarning = useSettingsStore((state) => state.showWarning)
  const triesFeedback = usePinTriesFeedback()

  const reEncryptAccounts = useReEncryptAccounts()

  // Kept from mount: finishing the first setup clears firstTime while this
  // screen is still up.
  const [{ changingPin }] = useState(start)
  const [loading, setLoading] = useState(false)
  const [pinChangeNotice, setPinChangeNotice] =
    useState<PinChangeNotice | null>(null)
  const [stage, setStage] = useState<Stage>(start.stage)
  const [targetAuthMode, setTargetAuthMode] =
    useState<AuthMode>(initialAuthMode)

  const [currentPinArray, setCurrentPinArray] = useState(() =>
    emptyPin(initialPinLength)
  )
  const [currentPassword, setCurrentPassword] = useState('')
  const [pinArray, setPinArray] = useState(() =>
    emptyPin(initialAuthMode === 'pin' ? initialPinLength : PIN_SIZE)
  )
  const [confirmationPinArray, setConfirmationPinArray] = useState(() =>
    emptyPin(initialAuthMode === 'pin' ? initialPinLength : PIN_SIZE)
  )
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [currentPinWrong, setCurrentPinWrong] = useState(false)
  const [verifyPending, setVerifyPending] = useState(false)
  const { shake, shakeStyle } = useAnimatedShake()
  const verifyingPin = useRef(false)
  const settingPin = useRef(false)
  const [pinLength, setPinLength] = useState(
    initialAuthMode === 'pin' ? initialPinLength : PIN_SIZE
  )

  const currentCredential =
    initialAuthMode === 'password'
      ? normalizeAppPassword(currentPassword)
      : currentPinArray.join('')
  const newCredential =
    targetAuthMode === 'password'
      ? normalizeAppPassword(newPassword)
      : pinArray.join('')
  const confirmationCredential =
    targetAuthMode === 'password'
      ? normalizeAppPassword(confirmPassword)
      : confirmationPinArray.join('')

  const currentFilled =
    initialAuthMode === 'password'
      ? currentPassword.length > 0
      : !currentPinArray.includes('')
  const nextFilled =
    targetAuthMode === 'password'
      ? isValidAppPassword(newPassword)
      : !pinArray.includes('')
  const confirmationFilled =
    targetAuthMode === 'password'
      ? confirmPassword.length > 0
      : !confirmationPinArray.includes('')
  const credentialsMatch = newCredential === confirmationCredential
  const busy = loading || verifyPending
  const attemptsExhausted =
    useAuthStore((state) =>
      isPinAttemptsExhausted(
        toPinAttempts(state.pinTries, state.pinMaxTries, state.pinTriesPolicy)
      )
    ) && stage === 'verify'

  function handlePinLengthChange(length: number) {
    if (busy) {
      return
    }
    setPinLength(length)
    setPinArray(emptyPin(length))
    setConfirmationPinArray(emptyPin(length))
  }

  function handleTargetAuthModeChange(mode: AuthMode) {
    if (busy || mode === targetAuthMode) {
      return
    }
    setTargetAuthMode(mode)
    setPinArray(emptyPin(pinLength))
    setConfirmationPinArray(emptyPin(pinLength))
    setNewPassword('')
    setConfirmPassword('')
  }

  function clearCurrent() {
    setCurrentPinArray(emptyPin(currentPinArray.length))
    setCurrentPassword('')
  }

  function handleClearCurrent() {
    if (busy) {
      return
    }
    clearCurrent()
  }

  function handleCurrentPinChange(newPin: React.SetStateAction<string[]>) {
    if (busy) {
      return
    }
    setCurrentPinArray(newPin)
    if (currentPinWrong) {
      setCurrentPinWrong(false)
    }
  }

  function handleCurrentPasswordChange(value: string) {
    if (busy) {
      return
    }
    setCurrentPassword(value)
    if (currentPinWrong) {
      setCurrentPinWrong(false)
    }
  }

  function handleConfirmationPinChange(newPin: React.SetStateAction<string[]>) {
    if (busy) {
      return
    }
    setConfirmationPinArray(newPin)
  }

  async function wipeAfterMaxTries() {
    const wiped = await secureWipeAfterMaxPinTries()
    if (!wiped) {
      setLockTriggered(true)
      toast.error(t('auth.wipeFailed'))
      return
    }
    router.replace('/')
  }

  // Once the tries are used up no credential may be checked here either; only
  // the wipe is retried.
  async function verifyCurrentPin() {
    const gate = getPinGate()
    if (gate === 'exhausted') {
      await wipeAfterMaxTries()
      return
    }
    if (gate === 'locked') {
      clearCurrent()
      return
    }
    const isValid = await validatePin(currentCredential)
    if (isValid) {
      resetPinTries()
      setStage('set')
      setCurrentPinWrong(false)
      return
    }
    clearCurrent()
    setCurrentPinWrong(true)
    // Shares the persisted unlock tries, so the credential cannot be guessed here.
    if (!isPinAttemptsExhausted(incrementPinTries())) {
      shake()
      return
    }
    await wipeAfterMaxTries()
  }

  function finishPinVerification() {
    verifyingPin.current = false
    setVerifyPending(false)
  }

  async function handleVerifyPin() {
    if (verifyingPin.current || !currentFilled) {
      return
    }
    verifyingPin.current = true
    setVerifyPending(true)
    try {
      await verifyCurrentPin()
    } catch (error) {
      finishPinVerification()
      throw error
    }
    finishPinVerification()
  }

  async function handleSetPinLater() {
    // Dev-only lock-screen skip. Encryption uses a random ephemeral key, never
    // a hardcoded PIN like "2121".
    if (!__DEV__) {
      return
    }
    await enableDevSkipPin()
    if (changingPin) {
      router.back()
      return
    }
    setFirstTime(false)
    if (showWarning) {
      router.replace('./warning')
    } else {
      router.replace('/')
    }
  }

  function handleConfirmPin() {
    if (!nextFilled) {
      return
    }
    setStage('re-enter')
  }

  function handleCancelPinChange() {
    clearCurrent()
    router.back()
  }

  function clearNext() {
    setPinArray(emptyPin(pinLength))
    setNewPassword('')
  }

  function clearConfirmation() {
    setConfirmationPinArray(emptyPin(pinLength))
    setConfirmPassword('')
  }

  function leaveAfterPinChange() {
    if (changingPin) {
      router.back()
      return
    }
    if (showWarning) {
      router.replace('./warning')
      return
    }
    router.replace('/')
  }

  function handleGoBack() {
    clearNext()
    clearConfirmation()
    setStage('set')
  }

  function restartAtVerify() {
    clearNext()
    clearConfirmation()
    clearCurrent()
    setCurrentPinWrong(true)
    setStage('verify')
    shake()
  }

  async function handleSetPin() {
    if (settingPin.current) {
      return
    }
    if (!nextFilled || newCredential !== confirmationCredential) {
      return
    }
    settingPin.current = true
    setLoading(true)
    const result = await changePinOrFail(
      {
        authMode: targetAuthMode,
        currentPin: currentCredential,
        newPin: newCredential
      },
      reEncryptAccounts
    )
    settingPin.current = false
    setLoading(false)

    if (result === 'currentPinRejected') {
      restartAtVerify()
      return
    }
    if (result === 'matchesDuress') {
      toast.error(
        targetAuthMode === 'password'
          ? t('auth.passwordMatchDuress')
          : t('auth.pinMatchDuressPin')
      )
      handleGoBack()
      return
    }
    if (result === 'reEncryptFailed') {
      toast.error(
        targetAuthMode === 'password'
          ? t('auth.passwordChangeError')
          : t('auth.pinChangeError')
      )
      return
    }

    clearCurrent()
    clearNext()
    clearConfirmation()
    void queryClient.invalidateQueries({
      queryKey: STORED_PIN_LENGTH_QUERY_KEY
    })
    void queryClient.invalidateQueries({
      queryKey: STORED_AUTH_MODE_QUERY_KEY
    })

    setSkipPin(false)
    setRequirePinMigration(false)
    // Also when changing: the first PIN may have been skipped, which leaves the
    // lock off.
    setRequiresAuth(true)
    if (!changingPin) {
      setFirstTime(false)
    }

    if (result === 'duressCleared' || result === 'duressClearFailed') {
      setPinChangeNotice(result)
      setStage('done')
      return
    }

    leaveAfterPinChange()
  }

  function getTitle() {
    if (stage === 'verify') {
      return initialAuthMode === 'password'
        ? t('auth.verifyPasswordTitle')
        : t('auth.verifyPinTitle')
    }
    if (stage === 'set') {
      return targetAuthMode === 'password'
        ? t('auth.setPasswordTitle')
        : t('auth.setPinTitle')
    }
    if (stage === 'done') {
      return targetAuthMode === 'password'
        ? t('auth.setPassword')
        : t('auth.setPin')
    }
    return targetAuthMode === 'password'
      ? t('auth.reenterPasswordTitle')
      : t('auth.reenterPinTitle')
  }

  function getFeedback() {
    if (stage === 'verify' && currentPinWrong && !currentFilled) {
      return (
        <SSText uppercase size="lg" center style={{ color: errorColor }}>
          {initialAuthMode === 'password'
            ? t('auth.wrongPassword')
            : t('auth.wrongPin')}
        </SSText>
      )
    }
    if (pinChangeNotice === 'duressCleared') {
      return (
        <SSText uppercase size="lg" center style={{ color: warning }}>
          {initialAuthMode === targetAuthMode
            ? t('auth.duressPinClearedPinLength')
            : t('auth.duressPinClearedAuthMode')}
        </SSText>
      )
    }
    if (pinChangeNotice === 'duressClearFailed') {
      return (
        <SSText uppercase size="lg" center style={{ color: errorColor }}>
          {t('auth.duressPinClearError')}
        </SSText>
      )
    }
    if (
      stage === 'set' &&
      targetAuthMode === 'password' &&
      newPassword.length > 0 &&
      !nextFilled
    ) {
      return (
        <SSText size="sm" color="muted" center>
          {t('auth.passwordMinLength', { count: APP_PASSWORD_MIN_LENGTH })}
        </SSText>
      )
    }
    if (stage === 're-enter' && confirmationFilled && credentialsMatch) {
      return (
        <SSVStack itemsCenter gap="xs">
          <SSIconCheckCircleThin height={32} width={32} />
          <SSText uppercase size="lg" color="muted" center>
            {targetAuthMode === 'password'
              ? t('auth.passwordsMatch')
              : t('auth.pinsMatch')}
          </SSText>
        </SSVStack>
      )
    }
    if (stage === 're-enter' && confirmationFilled && !credentialsMatch) {
      return (
        <SSText uppercase size="lg" center style={{ color: errorColor }}>
          {targetAuthMode === 'password'
            ? t('auth.passwordsDontMatch')
            : t('auth.pinsDontMatch')}
        </SSText>
      )
    }
    return null
  }

  const hasTypedNext =
    targetAuthMode === 'password' ? newPassword.length > 0 : nextFilled
  // The length picker leaves room for one action only; the keypad clears.
  const isChoosingPin = stage === 'set' && targetAuthMode === 'pin'

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <SSMainLayout
        style={{
          paddingBottom: Layout.mainContainer.paddingBottom,
          paddingTop: Math.max(Layout.mainContainer.paddingTop, insets.top + 32)
        }}
      >
        <SSVStack style={{ flex: 1, height: '100%' }}>
          <SSVStack gap="md" style={{ flex: 1, width: '100%' }}>
            <SSVStack gap="md">
              <SSText uppercase size="lg" color="muted" center weight="light">
                {getTitle()}
              </SSText>
              {stage === 'set' && (
                <SSHStack gap="sm" style={{ width: '100%' }}>
                  {AUTH_MODES.map((mode) => (
                    <SSButton
                      key={mode}
                      label={
                        mode === 'pin'
                          ? t('auth.modePin')
                          : t('auth.modePassword')
                      }
                      onPress={() => handleTargetAuthModeChange(mode)}
                      style={{ flex: 1 }}
                      variant={targetAuthMode === mode ? 'secondary' : 'ghost'}
                    />
                  ))}
                </SSHStack>
              )}
            </SSVStack>
            {stage === 'verify' && initialAuthMode === 'pin' && (
              <Animated.View style={[{ flex: 1, width: '100%' }, shakeStyle]}>
                <SSPinInput
                  pin={currentPinArray}
                  setPin={handleCurrentPinChange}
                  feedback={getFeedback()}
                  {...triesFeedback}
                />
              </Animated.View>
            )}
            {stage === 'verify' && initialAuthMode === 'password' && (
              <Animated.View style={[{ flex: 1, width: '100%' }, shakeStyle]}>
                <SSPasswordInput
                  {...triesFeedback}
                  autoFocus
                  disabled={busy || triesFeedback.disabled}
                  feedback={getFeedback()}
                  onChangeText={handleCurrentPasswordChange}
                  onSubmit={handleVerifyPin}
                  value={currentPassword}
                />
              </Animated.View>
            )}
            {stage === 'set' && targetAuthMode === 'pin' && (
              <SSPinInput
                pin={pinArray}
                setPin={setPinArray}
                belowInput={
                  <SSVStack gap="sm" itemsCenter>
                    <SSText uppercase size="sm" color="muted" center>
                      {t('auth.pinLength')}
                    </SSText>
                    <SSHStack gap="sm" style={{ alignItems: 'center' }}>
                      {Array.from(
                        { length: PIN_MAX_LENGTH - PIN_MIN_LENGTH + 1 },
                        (_, i) => PIN_MIN_LENGTH + i
                      ).map((length) => (
                        <Pressable
                          key={length}
                          onPress={() => handlePinLengthChange(length)}
                          style={{
                            alignItems: 'center',
                            borderColor:
                              length === pinLength
                                ? Colors.gray[200]
                                : Colors.gray[700],
                            borderRadius: 4,
                            borderWidth: 1,
                            height: 32,
                            justifyContent: 'center',
                            width: 32
                          }}
                        >
                          <SSText
                            size="sm"
                            color={length === pinLength ? undefined : 'muted'}
                            weight={length === pinLength ? 'bold' : 'regular'}
                          >
                            {String(length)}
                          </SSText>
                        </Pressable>
                      ))}
                    </SSHStack>
                  </SSVStack>
                }
              />
            )}
            {stage === 'set' && targetAuthMode === 'password' && (
              <SSPasswordInput
                autoFocus
                disabled={busy}
                feedback={getFeedback()}
                onChangeText={setNewPassword}
                onSubmit={handleConfirmPin}
                submitDisabled={!nextFilled}
                value={newPassword}
              />
            )}
            {stage === 're-enter' && targetAuthMode === 'pin' && (
              <SSPinInput
                pin={confirmationPinArray}
                setPin={handleConfirmationPinChange}
                feedback={getFeedback()}
              />
            )}
            {stage === 're-enter' && targetAuthMode === 'password' && (
              <SSPasswordInput
                autoFocus
                disabled={busy}
                feedback={getFeedback()}
                onChangeText={setConfirmPassword}
                onSubmit={handleSetPin}
                submitDisabled={!confirmationFilled || !credentialsMatch}
                value={confirmPassword}
              />
            )}
            {stage === 'done' && getFeedback()}
          </SSVStack>
          <SSVStack
            widthFull
            style={{
              justifyContent: 'flex-end',
              minHeight: isChoosingPin
                ? SINGLE_ACTION_MIN_HEIGHT
                : BOTTOM_ACTIONS_MIN_HEIGHT
            }}
          >
            {stage === 'verify' && currentFilled && (
              <SSButton
                label={
                  initialAuthMode === 'password'
                    ? t('auth.confirmPassword')
                    : t('auth.confirmPin')
                }
                variant="secondary"
                loading={verifyPending}
                disabled={busy}
                onPress={handleVerifyPin}
              />
            )}
            {stage === 'set' && nextFilled && (
              <SSButton
                label={
                  targetAuthMode === 'password'
                    ? t('auth.confirmPassword')
                    : t('auth.confirmPin')
                }
                variant="secondary"
                onPress={handleConfirmPin}
              />
            )}
            {stage === 'done' ? (
              <SSButton
                label={t('common.continue')}
                variant="secondary"
                onPress={leaveAfterPinChange}
              />
            ) : null}
            {stage === 're-enter' && confirmationFilled && credentialsMatch ? (
              <SSButton
                label={
                  targetAuthMode === 'password'
                    ? t('auth.setPassword')
                    : t('auth.setPin')
                }
                variant="secondary"
                loading={loading}
                disabled={busy}
                onPress={handleSetPin}
              />
            ) : null}
            {stage === 'verify' && !currentFilled && !attemptsExhausted && (
              <SSButton
                label={t('common.cancel')}
                variant="ghost"
                disabled={busy}
                onPress={() => router.back()}
              />
            )}
            {stage === 'verify' && currentFilled && (
              <SSButton
                label={t('common.clear')}
                variant="ghost"
                disabled={busy}
                onPress={handleClearCurrent}
              />
            )}
            {__DEV__ && stage === 'set' && !hasTypedNext && !changingPin ? (
              <SSButton
                label={t('auth.setPinLater')}
                variant="ghost"
                onPress={handleSetPinLater}
              />
            ) : null}
            {__DEV__ && stage === 'set' && !hasTypedNext && changingPin ? (
              <SSButton
                label={t('auth.noPin')}
                variant="ghost"
                onPress={handleSetPinLater}
              />
            ) : null}
            {!__DEV__ && stage === 'set' && !hasTypedNext && changingPin ? (
              <SSButton
                label={t('common.cancel')}
                variant="ghost"
                onPress={handleCancelPinChange}
              />
            ) : null}
            {stage === 'set' && hasTypedNext && !isChoosingPin && (
              <SSButton
                label={t('common.clear')}
                variant="ghost"
                onPress={clearNext}
              />
            )}
            {stage === 're-enter' && !confirmationFilled && (
              <SSButton
                label={t('common.goBack')}
                variant="ghost"
                disabled={busy}
                onPress={handleGoBack}
              />
            )}
            {stage === 're-enter' && confirmationFilled ? (
              <SSButton
                label={t('common.clear')}
                variant="ghost"
                disabled={busy}
                onPress={clearConfirmation}
              />
            ) : null}
          </SSVStack>
        </SSVStack>
      </SSMainLayout>
    </KeyboardAvoidingView>
  )
}
