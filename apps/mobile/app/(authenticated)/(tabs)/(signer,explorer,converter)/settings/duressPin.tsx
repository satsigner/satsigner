import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import type { SetStateAction } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'

import { SSIconCheckCircleThin, SSIconCircleXThin } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSPasswordInput from '@/components/SSPasswordInput'
import SSPinInput from '@/components/SSPinInput'
import SSText from '@/components/SSText'
import { APP_PASSWORD_MAX_LENGTH, APP_PASSWORD_MIN_LENGTH } from '@/config/auth'
import { useStoredAuthMode } from '@/hooks/useStoredAuthMode'
import { useStoredPinLength } from '@/hooks/useStoredPinLength'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Layout, Sizes } from '@/styles'
import { setDuressPinSafely } from '@/utils/duressPin'
import { emptyPin } from '@/utils/pin'
import type { AuthMode } from '@/utils/pin'

type Stage = 'set' | 're-enter'

const BOTTOM_ACTIONS_MIN_HEIGHT = Sizes.button.height * 2 + Layout.vStack.gap.md

function isValidDuressPassword(value: string): boolean {
  return (
    value.length >= APP_PASSWORD_MIN_LENGTH &&
    value.length <= APP_PASSWORD_MAX_LENGTH
  )
}

export default function SetDuressPin() {
  const pinLength = useStoredPinLength()
  const authMode = useStoredAuthMode()
  if (pinLength === undefined || authMode === undefined) {
    return null
  }
  // The duress credential must match the main auth mode (and PIN length when in PIN mode).
  return (
    <SetDuressPinForm
      key={`${authMode}-${pinLength}`}
      authMode={authMode}
      pinLength={pinLength}
    />
  )
}

function SetDuressPinForm({
  authMode,
  pinLength
}: {
  authMode: AuthMode
  pinLength: number
}) {
  const router = useRouter()
  const insets = useSafeAreaInsets()

  const [loading, setLoading] = useState(false)
  const submitting = useRef(false)
  const [stage, setStage] = useState<Stage>('set')

  const [pinArray, setPinArray] = useState(() => emptyPin(pinLength))
  const [confirmationPinArray, setConfirmationPinArray] = useState(() =>
    emptyPin(pinLength)
  )
  const [password, setPassword] = useState('')
  const [confirmationPassword, setConfirmationPassword] = useState('')

  const isPasswordMode = authMode === 'password'
  const credential = isPasswordMode ? password : pinArray.join('')
  const confirmationCredential = isPasswordMode
    ? confirmationPassword
    : confirmationPinArray.join('')
  const filled = isPasswordMode
    ? isValidDuressPassword(password)
    : !pinArray.includes('')
  const hasTyped = isPasswordMode ? password.length > 0 : filled
  const confirmationFilled = isPasswordMode
    ? confirmationPassword.length > 0
    : !confirmationPinArray.includes('')
  const credentialsMatch = credential === confirmationCredential

  function clearFirst() {
    if (loading) {
      return
    }
    setPinArray(emptyPin(pinLength))
    setPassword('')
  }

  function clearConfirmation() {
    if (loading) {
      return
    }
    setConfirmationPinArray(emptyPin(pinLength))
    setConfirmationPassword('')
  }

  function resetAll() {
    setPinArray(emptyPin(pinLength))
    setConfirmationPinArray(emptyPin(pinLength))
    setPassword('')
    setConfirmationPassword('')
  }

  function handleConfirmationPinChange(update: SetStateAction<string[]>) {
    if (loading) {
      return
    }
    setConfirmationPinArray(update)
  }

  function handleGoBack() {
    if (loading) {
      return
    }
    resetAll()
    setStage('set')
  }

  async function persistDuressPin(value: string) {
    const result = await setDuressPinSafely(value)
    if (result === 'mainPinMissing') {
      toast.error(t('auth.pinMustBeSetBeforeDuress'))
    }
    if (result === 'matchesMainPin') {
      toast.error(
        isPasswordMode
          ? t('auth.passwordMatchDuress')
          : t('auth.pinMatchDuressPin')
      )
      resetAll()
      setStage('set')
    }
    if (result === 'failed') {
      toast.error(t('auth.duressPinSetFailed'))
    }
    return result === 'set'
  }

  function handleSetPinLater() {
    resetAll()
    router.back()
  }

  function handleConfirmPin() {
    if (!filled) {
      return
    }
    setStage('re-enter')
  }

  async function handleSetPin() {
    if (submitting.current) {
      return
    }
    if (!filled || credential !== confirmationCredential) {
      return
    }

    submitting.current = true
    setLoading(true)
    const isPinSet = await persistDuressPin(credential)
    submitting.current = false
    setLoading(false)

    if (!isPinSet) {
      return
    }

    resetAll()
    router.back()
  }

  function getTitle() {
    if (stage === 'set') {
      return isPasswordMode
        ? t('auth.setDuressPasswordTitle')
        : t('auth.setDuressPinTitle')
    }
    return isPasswordMode
      ? t('auth.reenterDuressPasswordTitle')
      : t('auth.reenterDuressPinTitle')
  }

  function getFeedback() {
    if (stage === 'set' && isPasswordMode && password.length > 0 && !filled) {
      return (
        <SSText size="sm" color="muted" center>
          {t('auth.passwordMinLength', { count: APP_PASSWORD_MIN_LENGTH })}
        </SSText>
      )
    }
    if (stage !== 're-enter' || !confirmationFilled) {
      return null
    }
    if (credentialsMatch) {
      return (
        <SSVStack itemsCenter gap="xs">
          <SSIconCheckCircleThin height={32} width={32} />
          <SSText uppercase size="lg" color="muted" center>
            {isPasswordMode ? t('auth.passwordsMatch') : t('auth.pinsMatch')}
          </SSText>
        </SSVStack>
      )
    }
    return (
      <SSVStack itemsCenter gap="xs">
        <SSIconCircleXThin height={32} width={32} />
        <SSText uppercase size="lg" color="muted" center>
          {isPasswordMode
            ? t('auth.passwordsDontMatch')
            : t('auth.pinsDontMatch')}
        </SSText>
      </SSVStack>
    )
  }

  return (
    <SSMainLayout
      style={{
        paddingBottom: Layout.mainContainer.paddingBottom,
        paddingTop: Math.max(Layout.mainContainer.paddingTop, insets.top + 32)
      }}
    >
      <SSVStack style={{ flex: 1 }} itemsCenter justifyBetween>
        <SSVStack gap="md" style={{ flex: 1, width: '100%' }}>
          <SSVStack>
            <SSText uppercase size="lg" color="muted" center>
              {getTitle()}
            </SSText>
          </SSVStack>
          {stage === 'set' && !isPasswordMode && (
            <SSPinInput pin={pinArray} setPin={setPinArray} />
          )}
          {stage === 'set' && isPasswordMode && (
            <SSPasswordInput
              autoFocus
              disabled={loading}
              feedback={getFeedback()}
              onChangeText={setPassword}
              onSubmit={handleConfirmPin}
              submitDisabled={!filled}
              value={password}
            />
          )}
          {stage === 're-enter' && !isPasswordMode && (
            <SSPinInput
              pin={confirmationPinArray}
              setPin={handleConfirmationPinChange}
              feedback={getFeedback()}
            />
          )}
          {stage === 're-enter' && isPasswordMode && (
            <SSPasswordInput
              autoFocus
              disabled={loading}
              feedback={getFeedback()}
              onChangeText={setConfirmationPassword}
              onSubmit={handleSetPin}
              submitDisabled={!confirmationFilled || !credentialsMatch}
              value={confirmationPassword}
            />
          )}
        </SSVStack>
        <SSVStack
          widthFull
          style={{
            justifyContent: 'flex-end',
            minHeight: BOTTOM_ACTIONS_MIN_HEIGHT
          }}
        >
          {stage === 'set' && filled && (
            <SSButton
              label={
                isPasswordMode
                  ? t('auth.confirmDuressPassword')
                  : t('auth.confirmDuressPin')
              }
              variant="secondary"
              onPress={handleConfirmPin}
            />
          )}
          {stage === 're-enter' && confirmationFilled && credentialsMatch && (
            <SSButton
              label={
                isPasswordMode
                  ? t('auth.setDuressPassword')
                  : t('auth.setDuressPin')
              }
              variant="secondary"
              loading={loading}
              disabled={loading}
              onPress={handleSetPin}
            />
          )}
          {stage === 'set' && !hasTyped && (
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={handleSetPinLater}
            />
          )}
          {stage === 'set' && hasTyped && (
            <SSButton
              label={t('common.clear')}
              variant="ghost"
              onPress={clearFirst}
            />
          )}
          {stage === 're-enter' && !confirmationFilled && (
            <SSButton
              label={t('common.goBack')}
              variant="ghost"
              disabled={loading}
              onPress={handleGoBack}
            />
          )}
          {stage === 're-enter' && confirmationFilled && (
            <SSButton
              label={t('common.clear')}
              variant="ghost"
              disabled={loading}
              onPress={clearConfirmation}
            />
          )}
        </SSVStack>
      </SSVStack>
    </SSMainLayout>
  )
}
