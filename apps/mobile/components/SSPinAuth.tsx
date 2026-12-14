import { Pressable } from 'react-native'
import Animated from 'react-native-reanimated'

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
  title?: string
} & Pick<SSPinInputProps, 'feedbackBold' | 'feedbackColor' | 'feedbackText'>

function SSPinAuth({
  onTitlePress,
  title,
  onSuccess,
  onFail,
  onTriesOver,
  maxTries,
  ...props
}: SSPinAuthProps) {
  const { shake, shakeStyle } = useAnimatedShake()
  const { pin, verifying, handleFillEnded, setPin } = usePinAuth({
    maxTries,
    onFail: () => {
      shake()
      onFail?.()
    },
    onSuccess,
    onTriesOver
  })
  const triesFeedback = usePinTriesFeedback()

  const titleText = (
    <SSText
      uppercase
      size="lg"
      color="muted"
      center
      style={{ color: gray[300] }}
    >
      {verifying ? t('auth.unlocking') : title}
    </SSText>
  )

  return (
    <SSVStack
      itemsCenter
      gap={title ? 'lg' : 'none'}
      style={{ flex: 1, width: '100%' }}
    >
      {title && onTitlePress && (
        <Pressable onPress={onTitlePress}>{titleText}</Pressable>
      )}
      {title && !onTitlePress && titleText}
      <Animated.View style={[{ flex: 1, width: '100%' }, shakeStyle]}>
        {pin !== null && !verifying && (
          <SSPinInput
            pin={pin}
            setPin={setPin}
            onFillEnded={handleFillEnded}
            {...triesFeedback}
            {...props}
          />
        )}
      </Animated.View>
    </SSVStack>
  )
}

export default SSPinAuth
