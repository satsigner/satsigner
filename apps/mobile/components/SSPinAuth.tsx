import { Pressable } from 'react-native'
import Animated from 'react-native-reanimated'

import SSPasswordInput from '@/components/SSPasswordInput'
import SSPinInput from '@/components/SSPinInput'
import type { SSPinInputProps } from '@/components/SSPinInput'
import SSText from '@/components/SSText'
import { useAnimatedShake } from '@/hooks/useAnimatedShake'
import { usePinAuth } from '@/hooks/usePinAuth'
import type { UsePinAuthProps } from '@/hooks/usePinAuth'
import { usePinTriesFeedback } from '@/hooks/usePinTriesFeedback'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { gray } from '@/styles/colors'

type SSPinAuthProps = UsePinAuthProps & {
  onTitlePress?: () => void
  /** Shown instead of `title` when the app unlocks with a password. */
  passwordTitle?: string
  title?: string
} & Pick<SSPinInputProps, 'feedbackBold' | 'feedbackColor' | 'feedbackText'>

function SSPinAuth({
  onTitlePress,
  passwordTitle,
  title,
  onSuccess,
  onFail,
  onTriesOver,
  maxTries,
  ...props
}: SSPinAuthProps) {
  const { shake, shakeStyle } = useAnimatedShake()
  const {
    authMode,
    handleFillEnded,
    handlePasswordSubmit,
    password,
    pin,
    setPassword,
    setPin,
    verifying
  } = usePinAuth({
    maxTries,
    onFail: () => {
      shake()
      onFail?.()
    },
    onSuccess,
    onTriesOver
  })
  const triesFeedback = usePinTriesFeedback()

  const resolvedTitle =
    authMode === 'password' && passwordTitle ? passwordTitle : title

  const titleText = (
    <SSText
      uppercase
      size="lg"
      color="muted"
      center
      style={{ color: gray[300] }}
    >
      {verifying ? t('auth.unlocking') : resolvedTitle}
    </SSText>
  )

  return (
    <SSVStack
      itemsCenter
      gap={resolvedTitle ? 'lg' : 'none'}
      style={{ flex: 1, width: '100%' }}
    >
      {resolvedTitle && onTitlePress && (
        <Pressable onPress={onTitlePress}>{titleText}</Pressable>
      )}
      {resolvedTitle && !onTitlePress && titleText}
      <Animated.View style={[{ flex: 1, width: '100%' }, shakeStyle]}>
        {authMode === 'pin' && pin !== null && !verifying && (
          <SSPinInput
            pin={pin}
            setPin={setPin}
            onFillEnded={handleFillEnded}
            {...triesFeedback}
            {...props}
          />
        )}
        {authMode === 'password' && !verifying && (
          <SSPasswordInput
            autoFocus
            onChangeText={setPassword}
            onSubmit={handlePasswordSubmit}
            submitDisabled={!password}
            submitLabel={t('auth.unlock')}
            value={password}
            {...triesFeedback}
            {...props}
          />
        )}
      </Animated.View>
    </SSVStack>
  )
}

export default SSPinAuth
