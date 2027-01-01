import { StyleSheet, View } from 'react-native'

import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import type { NostrChatSenderTrust } from '@/store/nostrChatSettings'
import { Colors } from '@/styles'

const ACTION_HIT_SLOP = 8
const PRESSED_OPACITY = 0.6
const DOT_SIZE = 5

type SSChatSenderTrustBannerProps = {
  isFollowed: boolean | null
  trust: NostrChatSenderTrust | null
  onSetTrust: (trust: NostrChatSenderTrust | null) => void
}

function getStatusLabel(
  isFollowed: boolean | null,
  trust: NostrChatSenderTrust | null
): string | null {
  if (trust === 'trusted') {
    return isFollowed === false
      ? t('nostrIdentity.chat.senderTrust.trustedNotFollowing')
      : t('nostrIdentity.chat.senderTrust.trusted')
  }
  if (trust === 'untrusted') {
    return isFollowed === true
      ? t('nostrIdentity.chat.senderTrust.untrustedFollowing')
      : t('nostrIdentity.chat.senderTrust.untrusted')
  }
  if (isFollowed === false) {
    return t('nostrIdentity.chat.senderTrust.notFollowing')
  }
  if (isFollowed === true) {
    return t('nostrIdentity.chat.senderTrust.following')
  }
  return null
}

function getDotStyle(
  isFollowed: boolean | null,
  trust: NostrChatSenderTrust | null
) {
  if (trust === 'trusted') {
    return styles.dotTrusted
  }
  if (trust === 'untrusted') {
    return styles.dotUntrusted
  }
  if (isFollowed === false) {
    return styles.dotUnknown
  }
  return null
}

/**
 * Minimal status strip below the chat header showing follow / local trust
 * state with quiet inline controls saved only on this device.
 */
function SSChatSenderTrustBanner({
  isFollowed,
  trust,
  onSetTrust
}: SSChatSenderTrustBannerProps) {
  const statusLabel = getStatusLabel(isFollowed, trust)
  if (statusLabel === null && trust === null) {
    return null
  }

  const dotStyle = getDotStyle(isFollowed, trust)

  function handleTrust() {
    onSetTrust('trusted')
  }

  function handleUntrust() {
    onSetTrust('untrusted')
  }

  function handleReset() {
    onSetTrust(null)
  }

  return (
    <View style={styles.bar}>
      <SSHStack justifyBetween style={styles.row}>
        <SSHStack gap="xs" style={styles.status}>
          {dotStyle ? <View style={[styles.dot, dotStyle]} /> : null}
          <SSText
            size="xxs"
            uppercase
            color={trust !== null ? 'white' : 'muted'}
            numberOfLines={1}
            style={styles.statusText}
          >
            {statusLabel}
          </SSText>
        </SSHStack>
        <SSHStack gap="md" style={styles.actions}>
          {trust === null && isFollowed === false ? (
            <SSPressable
              accessibilityRole="button"
              activeOpacity={PRESSED_OPACITY}
              hitSlop={ACTION_HIT_SLOP}
              onPress={handleTrust}
            >
              <SSText size="xxs" uppercase weight="medium" color="white">
                {t('nostrIdentity.chat.senderTrust.markTrusted')}
              </SSText>
            </SSPressable>
          ) : null}
          {trust === null ? (
            <SSPressable
              accessibilityRole="button"
              activeOpacity={PRESSED_OPACITY}
              hitSlop={ACTION_HIT_SLOP}
              onPress={handleUntrust}
            >
              <SSText size="xxs" uppercase color="muted">
                {t('nostrIdentity.chat.senderTrust.markUntrusted')}
              </SSText>
            </SSPressable>
          ) : (
            <SSPressable
              accessibilityRole="button"
              activeOpacity={PRESSED_OPACITY}
              hitSlop={ACTION_HIT_SLOP}
              onPress={handleReset}
            >
              <SSText size="xxs" uppercase color="muted">
                {t('nostrIdentity.chat.senderTrust.reset')}
              </SSText>
            </SSPressable>
          )}
        </SSHStack>
      </SSHStack>
    </View>
  )
}

const styles = StyleSheet.create({
  actions: {
    alignItems: 'center',
    flexShrink: 0
  },
  bar: {
    borderBottomColor: Colors.gray[900],
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6
  },
  dot: {
    borderRadius: DOT_SIZE / 2,
    height: DOT_SIZE,
    width: DOT_SIZE
  },
  dotTrusted: {
    backgroundColor: Colors.mutedGreen
  },
  dotUnknown: {
    backgroundColor: Colors.gray[400]
  },
  dotUntrusted: {
    backgroundColor: Colors.mutedRed
  },
  row: {
    alignItems: 'center',
    gap: 12
  },
  status: {
    alignItems: 'center',
    flexShrink: 1
  },
  statusText: {
    flexShrink: 1
  }
})

export default SSChatSenderTrustBanner
