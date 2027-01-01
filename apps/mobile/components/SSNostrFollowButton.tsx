import * as Haptics from 'expo-haptics'
import { ActivityIndicator, StyleSheet } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming
} from 'react-native-reanimated'

import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'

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
      <SSPressable
        accessibilityLabel={t(
          isFollowing
            ? 'nostrIdentity.contact.unfollow'
            : 'nostrIdentity.contact.follow'
        )}
        accessibilityRole="button"
        accessibilityState={{ busy: loading, disabled, selected: isFollowing }}
        disabled={disabled || loading}
        onPress={handlePress}
        style={[
          styles.button,
          isFollowing ? styles.followingButton : styles.followButton,
          disabled && styles.disabled
        ]}
      >
        {loading ? (
          <ActivityIndicator
            color={isFollowing ? Colors.white : Colors.black}
            size="small"
          />
        ) : (
          <SSText
            size="sm"
            uppercase
            weight="medium"
            style={isFollowing ? styles.followingText : styles.followText}
          >
            {t(
              isFollowing
                ? 'nostrIdentity.contact.following'
                : 'nostrIdentity.contact.follow'
            )}
          </SSText>
        )}
      </SSPressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: 3,
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    width: '100%'
  },
  disabled: {
    opacity: 0.45
  },
  followButton: {
    backgroundColor: Colors.white,
    borderColor: Colors.white,
    borderWidth: 1
  },
  followText: {
    color: Colors.black
  },
  followingButton: {
    backgroundColor: Colors.gray[925],
    borderColor: Colors.gray[600],
    borderWidth: 1
  },
  followingText: {
    color: Colors.white
  },
  wrap: {
    flex: 1,
    minWidth: 0
  }
})

export default SSNostrFollowButton
