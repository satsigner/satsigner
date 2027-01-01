import * as Haptics from 'expo-haptics'
import type { ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming
} from 'react-native-reanimated'

import SSIconChatBubble from '@/components/icons/SSIconChatBubble'
import SSIconHeart from '@/components/icons/SSIconHeart'
import SSIconLightning from '@/components/icons/SSIconLightning'
import SSIconRepost from '@/components/icons/SSIconRepost'
import SSIconButton from '@/components/SSIconButton'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import { formatShortSats } from '@/utils/format'

const ACTION_HIT_SLOP = 6
const ZAP_LONG_PRESS_DELAY_MS = 400
const ICON_STROKE_WIDTH = 1.5
const LIGHTNING_ASPECT = 16 / 20
const LIGHTNING_SCALE = 0.72
const MICRO_SPRING = { damping: 12, stiffness: 360 }

const ICON_SIZE = {
  md: 20,
  sm: 18
} as const

type ZapAction = {
  canZap: boolean
  onLongPress: () => void
  onPress: () => void
  totalSats?: number
  /** The total counts a capped sample of receipts, so more may exist. */
  totalIsLowerBound?: boolean
  zapping: boolean
}

type SSNostrNoteActionsProps = {
  canEngage: boolean
  children?: ReactNode
  likeCount: number
  likedByMe: boolean
  onLikeCountPress?: () => void
  onLikePress: () => void
  onReplyPress?: () => void
  onRepostPress: () => void
  replyCount?: number
  repostCount: number
  repostedByMe: boolean
  showCounts?: boolean
  size?: keyof typeof ICON_SIZE
  style?: StyleProp<ViewStyle>
  toggling: boolean
  zap?: ZapAction
}

function ActionCount({
  active,
  count,
  label,
  visible
}: {
  active: boolean
  count: number
  label?: string
  visible: boolean
}) {
  if (!visible || count === 0) {
    return null
  }
  return (
    <SSText size="xs" color={active ? 'white' : 'muted'}>
      {label ?? count}
    </SSText>
  )
}

function SSNostrNoteActions({
  canEngage,
  children,
  likeCount,
  likedByMe,
  onLikeCountPress,
  onLikePress,
  onReplyPress,
  onRepostPress,
  replyCount = 0,
  repostCount,
  repostedByMe,
  showCounts = true,
  size = 'md',
  style,
  toggling,
  zap
}: SSNostrNoteActionsProps) {
  const iconSize = ICON_SIZE[size]
  const disabled = !canEngage || toggling
  const likeCountPressable =
    Boolean(onLikeCountPress) && showCounts && likeCount > 0
  const zapTotalSats = zap?.totalSats ?? 0
  const zapTotalLabel = formatShortSats(zapTotalSats, zap?.totalIsLowerBound)
  const zapAccessibilityLabel =
    showCounts && zapTotalSats > 0
      ? t('nostrIdentity.note.zapWithTotal', { total: zapTotalLabel })
      : t('nostrIdentity.note.zap')

  const heartScale = useSharedValue(1)
  const repostRotation = useSharedValue(0)
  const zapScale = useSharedValue(1)

  const heartAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }]
  }))

  const repostAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${repostRotation.value}deg` }]
  }))

  const zapAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: zapScale.value }]
  }))

  function handleAnimatedLikePress() {
    void Haptics.impactAsync(
      likedByMe
        ? Haptics.ImpactFeedbackStyle.Light
        : Haptics.ImpactFeedbackStyle.Medium
    )
    heartScale.set(
      withSequence(
        withTiming(likedByMe ? 0.82 : 1.32, { duration: 95 }),
        withSpring(1, MICRO_SPRING)
      )
    )
    onLikePress()
  }

  function handleAnimatedRepostPress() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    repostRotation.set(
      withSequence(
        withTiming(repostedByMe ? -180 : 180, { duration: 240 }),
        withTiming(0, { duration: 0 })
      )
    )
    onRepostPress()
  }

  function handleAnimatedZapPress() {
    if (!zap) {
      return
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    zapScale.set(
      withSequence(
        withTiming(1.3, { duration: 90 }),
        withSpring(1, MICRO_SPRING)
      )
    )
    zap.onPress()
  }

  function handleAnimatedZapLongPress() {
    if (!zap) {
      return
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
    zap.onLongPress()
  }

  function handleAnimatedReplyPress() {
    if (!onReplyPress) {
      return
    }
    void Haptics.selectionAsync()
    onReplyPress()
  }

  return (
    <SSHStack gap="none" style={[styles.row, style]}>
      {onReplyPress ? (
        <SSIconButton
          accessibilityLabel={t('nostrIdentity.note.replyTitle')}
          hitSlop={ACTION_HIT_SLOP}
          onPress={handleAnimatedReplyPress}
          style={styles.action}
        >
          <SSIconChatBubble
            width={iconSize - 2}
            height={iconSize - 2}
            color={Colors.gray[300]}
          />
          <ActionCount active={false} count={replyCount} visible={showCounts} />
        </SSIconButton>
      ) : null}
      <SSIconButton
        accessibilityLabel={t(
          repostedByMe
            ? 'nostrIdentity.note.undoRepostTitle'
            : 'nostrIdentity.note.repostTitle'
        )}
        accessibilityState={{ disabled, selected: repostedByMe }}
        disabled={disabled}
        hitSlop={ACTION_HIT_SLOP}
        onPress={handleAnimatedRepostPress}
        style={styles.action}
      >
        <Animated.View style={repostAnimatedStyle}>
          <SSIconRepost
            width={iconSize}
            height={iconSize}
            color={repostedByMe ? Colors.mainGreen : undefined}
          />
        </Animated.View>
        <ActionCount
          active={repostedByMe}
          count={repostCount}
          visible={showCounts}
        />
      </SSIconButton>
      <SSIconButton
        accessibilityLabel={t(
          likedByMe
            ? 'nostrIdentity.note.unlikeTitle'
            : 'nostrIdentity.note.likeTitle'
        )}
        accessibilityState={{ disabled, selected: likedByMe }}
        disabled={disabled}
        hitSlop={ACTION_HIT_SLOP}
        onPress={handleAnimatedLikePress}
        style={[styles.action, likeCountPressable && styles.actionBeforeCount]}
      >
        <Animated.View style={heartAnimatedStyle}>
          <SSIconHeart
            width={iconSize}
            height={iconSize}
            color={likedByMe ? Colors.mainRed : undefined}
            filled={likedByMe}
          />
        </Animated.View>
        <ActionCount
          active={likedByMe}
          count={likeCount}
          visible={showCounts && !likeCountPressable}
        />
      </SSIconButton>
      {likeCountPressable ? (
        <SSPressable
          accessibilityLabel={t('nostrIdentity.note.reactions.showAll')}
          accessibilityRole="button"
          hitSlop={ACTION_HIT_SLOP}
          onPress={onLikeCountPress}
          style={styles.count}
        >
          <ActionCount active={likedByMe} count={likeCount} visible />
        </SSPressable>
      ) : null}
      {zap ? (
        <SSIconButton
          accessibilityHint={t('nostrIdentity.note.zapLongPressHint')}
          accessibilityLabel={zapAccessibilityLabel}
          accessibilityState={{ busy: zap.zapping, disabled: !zap.canZap }}
          delayLongPress={ZAP_LONG_PRESS_DELAY_MS}
          disabled={!zap.canZap || zap.zapping}
          hitSlop={ACTION_HIT_SLOP}
          onLongPress={handleAnimatedZapLongPress}
          onPress={handleAnimatedZapPress}
          style={[styles.action, styles.zapAction]}
        >
          <Animated.View
            style={[
              styles.bolt,
              zapAnimatedStyle,
              { height: iconSize, width: iconSize }
            ]}
          >
            <SSIconLightning
              width={iconSize * LIGHTNING_SCALE * LIGHTNING_ASPECT}
              height={iconSize * LIGHTNING_SCALE}
              stroke={zap.zapping ? Colors.gold : Colors.gray[300]}
              strokeWidth={ICON_STROKE_WIDTH}
            />
          </Animated.View>
          <ActionCount
            active={zap.zapping}
            count={zapTotalSats}
            visible={showCounts}
            label={zapTotalLabel}
          />
        </SSIconButton>
      ) : null}
      {children}
    </SSHStack>
  )
}

const styles = StyleSheet.create({
  action: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    minHeight: 36,
    minWidth: 52,
    paddingRight: 12
  },
  actionBeforeCount: {
    minWidth: 0,
    paddingRight: 6
  },
  bolt: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  count: {
    justifyContent: 'center',
    minHeight: 36,
    paddingRight: 12
  },
  row: {
    alignItems: 'center'
  },
  zapAction: {
    minWidth: 0
  }
})

export default SSNostrNoteActions
