import { Pressable, StyleSheet, View } from 'react-native'

import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { NostrChatSenderTrust } from '@/store/nostrChatSettings'
import { Colors, Sizes } from '@/styles'

type SSChatSenderTrustBannerProps = {
  isFollowed: boolean | null
  trust: NostrChatSenderTrust | null
  onSetTrust: (trust: NostrChatSenderTrust | null) => void
}

function getActionStyle({ pressed }: { pressed: boolean }) {
  return [styles.action, pressed && styles.pressed]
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

function getToneStyle(
  isFollowed: boolean | null,
  trust: NostrChatSenderTrust | null
) {
  if (trust === 'trusted') {
    return styles.bannerTrusted
  }
  if (trust === 'untrusted') {
    return styles.bannerUntrusted
  }
  if (isFollowed === false) {
    return styles.bannerUnknown
  }
  return styles.bannerDefault
}

function getStatusTextStyle(
  isFollowed: boolean | null,
  trust: NostrChatSenderTrust | null
) {
  if (trust === 'trusted') {
    return styles.textTrusted
  }
  if (trust === 'untrusted') {
    return styles.textUntrusted
  }
  if (isFollowed === false) {
    return styles.textUnknown
  }
  return styles.textDefault
}

/**
 * Shows whether the chat peer is followed and/or locally marked trusted or
 * untrusted, with one-tap local trust controls saved only on this device.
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
    <View style={[styles.banner, getToneStyle(isFollowed, trust)]}>
      <SSVStack gap="xs">
        <SSHStack justifyBetween style={styles.row}>
          <SSText
            size="xs"
            weight="medium"
            style={[styles.statusText, getStatusTextStyle(isFollowed, trust)]}
          >
            {statusLabel}
          </SSText>
          <SSHStack gap="xs" style={styles.actions}>
            {trust !== 'trusted' ? (
              <Pressable
                onPress={handleTrust}
                style={getActionStyle}
                accessibilityRole="button"
              >
                <SSText size="xs" weight="medium" style={styles.textTrusted}>
                  {t('nostrIdentity.chat.senderTrust.markTrusted')}
                </SSText>
              </Pressable>
            ) : null}
            {trust !== 'untrusted' ? (
              <Pressable
                onPress={handleUntrust}
                style={getActionStyle}
                accessibilityRole="button"
              >
                <SSText size="xs" weight="medium" style={styles.textUntrusted}>
                  {t('nostrIdentity.chat.senderTrust.markUntrusted')}
                </SSText>
              </Pressable>
            ) : null}
            {trust !== null ? (
              <Pressable
                onPress={handleReset}
                style={getActionStyle}
                accessibilityRole="button"
              >
                <SSText size="xs" color="muted">
                  {t('nostrIdentity.chat.senderTrust.reset')}
                </SSText>
              </Pressable>
            ) : null}
          </SSHStack>
        </SSHStack>
      </SSVStack>
    </View>
  )
}

const styles = StyleSheet.create({
  action: {
    borderColor: Colors.gray[700],
    borderRadius: Sizes.panel.borderRadius,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  actions: {
    flexShrink: 0
  },
  banner: {
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  bannerDefault: {
    backgroundColor: Colors.gray[950],
    borderBottomColor: Colors.gray[850]
  },
  bannerTrusted: {
    backgroundColor: Colors.gray[950],
    borderBottomColor: Colors.success
  },
  bannerUnknown: {
    backgroundColor: Colors.gray[900],
    borderBottomColor: Colors.warning
  },
  bannerUntrusted: {
    backgroundColor: Colors.gray[900],
    borderBottomColor: Colors.error
  },
  pressed: {
    opacity: 0.7
  },
  row: {
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8
  },
  statusText: {
    flexShrink: 1
  },
  textDefault: {
    color: Colors.gray[300]
  },
  textTrusted: {
    color: Colors.success
  },
  textUnknown: {
    color: Colors.warning
  },
  textUntrusted: {
    color: Colors.error
  }
})

export default SSChatSenderTrustBanner
