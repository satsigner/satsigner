import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import type { SetStateAction } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'

import { SSIconCheckCircleThin, SSIconCircleXThin } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSPinInput from '@/components/SSPinInput'
import SSText from '@/components/SSText'
import { useStoredPinLength } from '@/hooks/useStoredPinLength'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Layout, Sizes } from '@/styles'
import { setDuressPinSafely } from '@/utils/duressPin'
import { emptyPin } from '@/utils/pin'

type Stage = 'set' | 're-enter'

const BOTTOM_ACTIONS_MIN_HEIGHT = Sizes.button.height * 2 + Layout.vStack.gap.md

export default function SetDuressPin() {
  const pinLength = useStoredPinLength()
  if (pinLength === undefined) {
    return null
  }
  // The duress PIN must match the main PIN's length.
  return <SetDuressPinForm key={pinLength} pinLength={pinLength} />
}

function SetDuressPinForm({ pinLength }: { pinLength: number }) {
  const router = useRouter()
  const insets = useSafeAreaInsets()

  const [loading, setLoading] = useState(false)
  const submitting = useRef(false)
  const [stage, setStage] = useState<Stage>('set')

  const [pinArray, setPinArray] = useState(() => emptyPin(pinLength))
  const [confirmationPinArray, setConfirmationPinArray] = useState(() =>
    emptyPin(pinLength)
  )

  const pinFilled = !pinArray.includes('')
  const confirmationPinFilled = !confirmationPinArray.includes('')
  const pinsMatch = pinArray.join('') === confirmationPinArray.join('')

  function clearPin() {
    if (loading) {
      return
    }
    setPinArray(emptyPin(pinLength))
  }

  function clearConfirmationPin() {
    if (loading) {
      return
    }
    setConfirmationPinArray(emptyPin(pinLength))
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
    setPinArray(emptyPin(pinLength))
    setConfirmationPinArray(emptyPin(pinLength))
    setStage('set')
  }

  async function persistDuressPin(pin: string) {
    try {
      const result = await setDuressPinSafely(pin)
      if (result === 'mainPinMissing') {
        toast.error(t('auth.pinMustBeSetBeforeDuress'))
      }
      if (result === 'matchesMainPin') {
        toast.error(t('auth.pinMatchDuressPin'))
        setPinArray(emptyPin(pinLength))
        setConfirmationPinArray(emptyPin(pinLength))
        setStage('set')
      }
      if (result === 'failed') {
        toast.error(t('auth.duressPinSetFailed'))
      }
      return result === 'set'
    } catch {
      toast.error(t('auth.duressPinSetFailed'))
      return false
    }
  }

  function handleSetPinLater() {
    setPinArray(emptyPin(pinLength))
    setConfirmationPinArray(emptyPin(pinLength))
    router.back()
  }

  function handleConfirmPin() {
    setStage('re-enter')
  }

  async function handleSetPin() {
    if (submitting.current) {
      return
    }
    if (pinArray.join('') !== confirmationPinArray.join('')) {
      return
    }

    submitting.current = true
    setLoading(true)
    const isPinSet = await persistDuressPin(pinArray.join(''))
    submitting.current = false
    setLoading(false)

    if (!isPinSet) {
      return
    }

    setPinArray(emptyPin(pinLength))
    setConfirmationPinArray(emptyPin(pinLength))
    router.back()
  }

  function getTitle() {
    if (stage === 'set') {
      return t('auth.setDuressPinTitle')
    }
    return t('auth.reenterDuressPinTitle')
  }

  function getFeedback() {
    if (!confirmationPinFilled) {
      return null
    }
    if (pinsMatch) {
      return (
        <SSVStack itemsCenter gap="xs">
          <SSIconCheckCircleThin height={32} width={32} />
          <SSText uppercase size="lg" color="muted" center>
            {t('auth.pinsMatch')}
          </SSText>
        </SSVStack>
      )
    }
    return (
      <SSVStack itemsCenter gap="xs">
        <SSIconCircleXThin height={32} width={32} />
        <SSText uppercase size="lg" color="muted" center>
          {t('auth.pinsDontMatch')}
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
          {stage === 'set' && (
            <SSPinInput pin={pinArray} setPin={setPinArray} />
          )}
          {stage === 're-enter' && (
            <SSPinInput
              pin={confirmationPinArray}
              setPin={handleConfirmationPinChange}
              feedback={getFeedback()}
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
          {stage === 'set' && pinFilled && (
            <SSButton
              label={t('auth.confirmDuressPin')}
              variant="secondary"
              onPress={() => handleConfirmPin()}
            />
          )}
          {stage === 're-enter' && confirmationPinFilled && pinsMatch && (
            <SSButton
              label={t('auth.setDuressPin')}
              variant="secondary"
              loading={loading}
              disabled={loading}
              onPress={() => handleSetPin()}
            />
          )}
          {stage === 'set' && !pinFilled && (
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={() => handleSetPinLater()}
            />
          )}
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
              disabled={loading}
              onPress={() => handleGoBack()}
            />
          )}
          {stage === 're-enter' && confirmationPinFilled && (
            <SSButton
              label={t('common.clear')}
              variant="ghost"
              disabled={loading}
              onPress={() => clearConfirmationPin()}
            />
          )}
        </SSVStack>
      </SSVStack>
    </SSMainLayout>
  )
}
