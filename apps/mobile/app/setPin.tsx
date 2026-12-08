import { useQueryClient } from '@tanstack/react-query'
import { Redirect, useRouter } from 'expo-router'
import React, { useRef, useState } from 'react'
import { Pressable } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { SSIconCheckCircleThin } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSPinInput from '@/components/SSPinInput'
import SSText from '@/components/SSText'
import { PIN_MAX_LENGTH, PIN_MIN_LENGTH, PIN_SIZE } from '@/config/auth'
import { useAnimatedShake } from '@/hooks/useAnimatedShake'
import { useAuthHydrated } from '@/hooks/useAuthHydrated'
import { usePinTriesFeedback } from '@/hooks/usePinTriesFeedback'
import useReEncryptAccounts from '@/hooks/useReEncryptAccounts'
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
import { emptyPin } from '@/utils/pin'
import { toPinAttempts } from '@/utils/pinAttempts'
import { changePinOrFail } from '@/utils/pinChange'
import { getPinGate, isPinAttemptsExhausted } from '@/utils/pinGate'
import { getPinSetupStart, isPinSetupLocked } from '@/utils/pinSetup'
import type { PinSetupStart } from '@/utils/pinSetup'
import { secureWipeAfterMaxPinTries } from '@/utils/secureWipe'

// 'done' is terminal: the new PIN is committed, so no keypad may be offered.
type Stage = 'verify' | 'set' | 're-enter' | 'done'

type PinChangeNotice = 'duressCleared' | 'duressClearFailed'

const BOTTOM_ACTIONS_MIN_HEIGHT = Sizes.button.height * 2 + Layout.vStack.gap.md

type SetPinFormProps = {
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
  if (!latchedFormProps) {
    const start = getPinSetupStart({ firstTime, requirePinMigration, skipPin })
    // The current PIN can only be typed at its stored length.
    const initialPinLength =
      start.stage === 'verify' ? storedPinLength : PIN_SIZE
    if (initialPinLength === undefined) {
      return null
    }
    const resolved = { initialPinLength, start }
    setLatchedFormProps(resolved)
    return (
      <SetPinForm
        initialPinLength={resolved.initialPinLength}
        start={resolved.start}
      />
    )
  }
  return (
    <SetPinForm
      initialPinLength={latchedFormProps.initialPinLength}
      start={latchedFormProps.start}
    />
  )
}

function SetPinForm({ initialPinLength, start }: SetPinFormProps) {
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

  const [currentPinArray, setCurrentPinArray] = useState(() =>
    emptyPin(initialPinLength)
  )
  const [pinArray, setPinArray] = useState(() => emptyPin(initialPinLength))
  const [confirmationPinArray, setConfirmationPinArray] = useState(() =>
    emptyPin(initialPinLength)
  )
  const [currentPinWrong, setCurrentPinWrong] = useState(false)
  const [verifyPending, setVerifyPending] = useState(false)
  const { shake, shakeStyle } = useAnimatedShake()
  const verifyingPin = useRef(false)
  const settingPin = useRef(false)
  const [pinLength, setPinLength] = useState(initialPinLength)

  const currentPinFilled = !currentPinArray.includes('')
  const pinFilled = !pinArray.includes('')
  const confirmationPinFilled = !confirmationPinArray.includes('')
  const pinsMatch = pinArray.join('') === confirmationPinArray.join('')
  const busy = loading || verifyPending
  const attemptsExhausted =
    useAuthStore(
      (state) =>
        toPinAttempts(state.pinTries, state.pinMaxTries, state.pinTriesPolicy)
          .status === 'exhausted'
    ) && stage === 'verify'

  function handlePinLengthChange(length: number) {
    if (busy) {
      return
    }
    setPinLength(length)
    setPinArray(emptyPin(length))
    setConfirmationPinArray(emptyPin(length))
  }

  function handleClearCurrentPin() {
    if (busy) {
      return
    }
    setCurrentPinArray(emptyPin(currentPinArray.length))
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

  // Once the tries are used up no PIN may be checked here either; only the
  // wipe is retried.
  async function verifyCurrentPin() {
    const gate = getPinGate()
    if (gate === 'exhausted') {
      await wipeAfterMaxTries()
      return
    }
    if (gate === 'locked') {
      setCurrentPinArray(emptyPin(currentPinArray.length))
      return
    }
    const isValid = await validatePin(currentPinArray.join(''))
    if (isValid) {
      resetPinTries()
      setStage('set')
      setCurrentPinWrong(false)
      return
    }
    setCurrentPinArray(emptyPin(currentPinArray.length))
    setCurrentPinWrong(true)
    // Shares the persisted unlock tries, so the PIN cannot be guessed here.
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
    if (verifyingPin.current) {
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
    setStage('re-enter')
  }

  function clearPin() {
    setPinArray(emptyPin(pinLength))
  }

  function clearConfirmationPin() {
    setConfirmationPinArray(emptyPin(pinLength))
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
    clearPin()
    clearConfirmationPin()
    setStage('set')
  }

  function restartAtVerify() {
    clearPin()
    clearConfirmationPin()
    setCurrentPinArray(emptyPin(currentPinArray.length))
    setCurrentPinWrong(true)
    setStage('verify')
    shake()
  }

  async function handleSetPin() {
    if (settingPin.current) {
      return
    }
    if (pinArray.join('') !== confirmationPinArray.join('')) {
      return
    }
    settingPin.current = true
    setLoading(true)
    let result: Awaited<ReturnType<typeof changePinOrFail>>
    try {
      result = await changePinOrFail(
        { currentPin: currentPinArray.join(''), newPin: pinArray.join('') },
        reEncryptAccounts
      )
    } catch {
      settingPin.current = false
      setLoading(false)
      toast.error(t('auth.pinChangeError'))
      return
    }
    settingPin.current = false
    setLoading(false)

    if (result === 'currentPinRejected') {
      restartAtVerify()
      return
    }
    if (result === 'matchesDuress') {
      toast.error(t('auth.pinMatchDuressPin'))
      handleGoBack()
      return
    }
    if (result === 'reEncryptFailed') {
      toast.error(t('auth.pinChangeError'))
      return
    }

    setCurrentPinArray(emptyPin(currentPinArray.length))
    clearPin()
    clearConfirmationPin()
    void queryClient.invalidateQueries({
      queryKey: STORED_PIN_LENGTH_QUERY_KEY
    })

    setSkipPin(false)
    setRequirePinMigration(false)
    if (!changingPin) {
      setFirstTime(false)
      setRequiresAuth(true)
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
      return t('auth.verifyPinTitle')
    }
    if (stage === 'set') {
      return t('auth.setPinTitle')
    }
    if (stage === 'done') {
      return t('auth.setPin')
    }
    return t('auth.reenterPinTitle')
  }

  function getFeedback() {
    if (stage === 'verify' && currentPinWrong && !currentPinFilled) {
      return (
        <SSText uppercase size="lg" center style={{ color: errorColor }}>
          {t('auth.wrongPin')}
        </SSText>
      )
    }
    if (pinChangeNotice === 'duressCleared') {
      return (
        <SSText uppercase size="lg" center style={{ color: warning }}>
          {t('auth.duressPinClearedPinLength')}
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
    if (stage === 're-enter' && confirmationPinFilled && pinsMatch) {
      return (
        <SSVStack itemsCenter gap="xs">
          <SSIconCheckCircleThin height={32} width={32} />
          <SSText uppercase size="lg" color="muted" center>
            {t('auth.pinsMatch')}
          </SSText>
        </SSVStack>
      )
    }
    if (stage === 're-enter' && confirmationPinFilled && !pinsMatch) {
      return (
        <SSText uppercase size="lg" center style={{ color: errorColor }}>
          {t('auth.pinsDontMatch')}
        </SSText>
      )
    }
    return null
  }

  return (
    <SSMainLayout
      style={{
        paddingBottom: Layout.mainContainer.paddingBottom,
        paddingTop: Math.max(Layout.mainContainer.paddingTop, insets.top + 32)
      }}
    >
      <SSVStack style={{ flex: 1, height: '100%' }}>
        <SSVStack gap="md" style={{ flex: 1, width: '100%' }}>
          <SSVStack>
            <SSText uppercase size="lg" color="muted" center weight="light">
              {getTitle()}
            </SSText>
          </SSVStack>
          {stage === 'verify' && (
            <Animated.View style={[{ flex: 1, width: '100%' }, shakeStyle]}>
              <SSPinInput
                pin={currentPinArray}
                setPin={handleCurrentPinChange}
                feedback={getFeedback()}
                {...triesFeedback}
              />
            </Animated.View>
          )}
          {stage === 'set' && (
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
          {stage === 're-enter' && (
            <SSPinInput
              pin={confirmationPinArray}
              setPin={handleConfirmationPinChange}
              feedback={getFeedback()}
            />
          )}
          {stage === 'done' && getFeedback()}
        </SSVStack>
        <SSVStack
          widthFull
          style={{
            justifyContent: 'flex-end',
            minHeight: BOTTOM_ACTIONS_MIN_HEIGHT
          }}
        >
          {stage === 'verify' && currentPinFilled && (
            <SSButton
              label={t('auth.confirmPin')}
              variant="secondary"
              loading={verifyPending}
              disabled={busy}
              onPress={handleVerifyPin}
            />
          )}
          {stage === 'set' && pinFilled && (
            <SSButton
              label={t('auth.confirmPin')}
              variant="secondary"
              onPress={() => handleConfirmPin()}
            />
          )}
          {stage === 'done' ? (
            <SSButton
              label={t('common.continue')}
              variant="secondary"
              onPress={() => leaveAfterPinChange()}
            />
          ) : null}
          {stage === 're-enter' && confirmationPinFilled && pinsMatch ? (
            <SSButton
              label={t('auth.setPin')}
              variant="secondary"
              loading={loading}
              disabled={busy}
              onPress={() => handleSetPin()}
            />
          ) : null}
          {stage === 'verify' && !currentPinFilled && !attemptsExhausted && (
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              disabled={busy}
              onPress={() => router.back()}
            />
          )}
          {stage === 'verify' && currentPinFilled && (
            <SSButton
              label={t('common.clear')}
              variant="ghost"
              disabled={busy}
              onPress={() => handleClearCurrentPin()}
            />
          )}
          {__DEV__ && stage === 'set' && !pinFilled && !changingPin ? (
            <SSButton
              label={t('auth.setPinLater')}
              variant="ghost"
              onPress={() => handleSetPinLater()}
            />
          ) : null}
          {__DEV__ && stage === 'set' && !pinFilled && changingPin ? (
            <SSButton
              label={t('auth.noPin')}
              variant="ghost"
              onPress={() => handleSetPinLater()}
            />
          ) : null}
          {!__DEV__ && stage === 'set' && !pinFilled && changingPin ? (
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={() => {
                setCurrentPinArray(emptyPin(currentPinArray.length))
                router.back()
              }}
            />
          ) : null}
          {stage === 'set' && pinFilled && (
            <SSButton
              label={t('common.clear')}
              variant="ghost"
              onPress={() => clearPin()}
            />
          )}
          {stage === 're-enter' && !confirmationPinFilled && (
            <SSButton
              label={t('common.goBack')}
              variant="ghost"
              disabled={busy}
              onPress={() => handleGoBack()}
            />
          )}
          {stage === 're-enter' && confirmationPinFilled ? (
            <SSButton
              label={t('common.clear')}
              variant="ghost"
              disabled={busy}
              onPress={() => clearConfirmationPin()}
            />
          ) : null}
        </SSVStack>
      </SSVStack>
    </SSMainLayout>
  )
}
