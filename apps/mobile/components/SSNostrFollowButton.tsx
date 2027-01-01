import * as Haptics from 'expo-haptics'
import { StyleSheet } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming
} from 'react-native-reanimated'

import SSButton from '@/components/SSButton'
import { t } from '@/locales'

const BUTTON_SPRING = { damping: 14, stiffness: 320 }

type SSNostrFollowButtonProps = {
  disabled?: boolean
  isFollowing: boolean
  loading?: boolean
  onPress: () => void
  style?: StyleProp<ViewStyle>
}

function SSNostrFollowButton({
  disabled = false,
  isFollowing,
  loading = false,
  onPress,
  style
}: SSNostrFollowButtonProps) {
  const scale = useSharedValue(1)

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }]
  }))

  const label = t(
    isFollowing
      ? 'nostrIdentity.contact.unfollow'
      : 'nostrIdentity.contact.follow'
  )

  function handlePress() {
    if (disabled || loading) {
      return
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    scale.set(
      withSequence(
        withTiming(0.94, { duration: 75 }),
        withSpring(1, BUTTON_SPRING)
      )
    )
    onPress()
  }

  return (
    <Animated.View style={[styles.wrap, animatedStyle, style]}>
      <SSButton
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={{ busy: loading, disabled, selected: isFollowing }}
        disabled={disabled}
        label={label}
        loading={loading}
        onPress={handlePress}
        variant={isFollowing ? 'outline' : 'secondary'}
      />
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    minWidth: 0
  }
})

export default SSNostrFollowButton
