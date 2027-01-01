import { nip19 } from 'nostr-tools'
import { StyleSheet, View } from 'react-native'

import SSIconCloseThin from '@/components/icons/SSIconCloseThin'
import SSIconButton from '@/components/SSIconButton'
import SSPressable from '@/components/SSPressable'
import SSRemoteImage from '@/components/SSRemoteImage'
import SSText from '@/components/SSText'
import { NOSTR_PRIVACY_MASK } from '@/constants/nostr'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { NostrWotHop } from '@/types/models/Nostr'
import { formatNpub } from '@/utils/format'
import { generateColorFromNpub } from '@/utils/nostr'

const AVATAR_SIZE = 44
const REMOVE_ICON_SIZE = 14

type SSNostrUserSearchRowProps = {
  displayName?: string
  mutualFollowCount?: number
  nip05?: string
  onPress: () => void
  onRemove?: () => void
  picture?: string
  privacyMode: boolean
  pubkey: string
  wotHop?: NostrWotHop
}

function getWotBadgeLabel(
  wotHop: NostrWotHop | undefined,
  mutualFollowCount: number
): string | null {
  if (wotHop === 1) {
    return t('nostrIdentity.search.followingBadge')
  }
  if (wotHop === 2 && mutualFollowCount > 0) {
    return t('nostrIdentity.search.mutualsBadge', { count: mutualFollowCount })
  }
  return null
}

function SSNostrUserSearchRow({
  displayName,
  mutualFollowCount = 0,
  nip05,
  onPress,
  onRemove,
  picture,
  privacyMode,
  pubkey,
  wotHop
}: SSNostrUserSearchRowProps) {
  const npub = nip19.npubEncode(pubkey)
  const fallbackColor = generateColorFromNpub(npub)
  const wotLabel = getWotBadgeLabel(wotHop, mutualFollowCount)
  const title = privacyMode
    ? NOSTR_PRIVACY_MASK
    : displayName?.trim() || formatNpub(npub)
  const subtitle = privacyMode
    ? NOSTR_PRIVACY_MASK
    : nip05?.trim() || (displayName?.trim() ? formatNpub(npub) : '')

  return (
    <SSPressable style={styles.card} onPress={onPress}>
      <SSHStack gap="sm" style={styles.row}>
        <View style={[styles.avatar, { backgroundColor: fallbackColor }]}>
          {picture && !privacyMode ? (
            <SSRemoteImage
              uri={picture}
              style={styles.avatarImage}
              resizeMode="cover"
            />
          ) : null}
        </View>

        <SSVStack gap="xxs" style={styles.meta}>
          <SSHStack gap="xs">
            <SSText
              size="md"
              weight="medium"
              numberOfLines={1}
              style={styles.name}
            >
              {title}
            </SSText>
            {wotLabel ? (
              <View
                style={[
                  styles.badge,
                  wotHop === 1 ? styles.badgeDirect : styles.badgeMutual
                ]}
              >
                <SSText
                  size="xxs"
                  color={wotHop === 1 ? 'white' : 'muted'}
                  numberOfLines={1}
                >
                  {wotLabel}
                </SSText>
              </View>
            ) : null}
          </SSHStack>
          {subtitle ? (
            <SSText size="xs" color="muted" numberOfLines={1}>
              {subtitle}
            </SSText>
          ) : null}
        </SSVStack>

        {onRemove ? (
          <SSIconButton
            accessibilityLabel={t('nostrIdentity.search.removeRecent')}
            onPress={onRemove}
            style={styles.removeButton}
          >
            <SSIconCloseThin
              color={Colors.gray[400]}
              height={REMOVE_ICON_SIZE}
              width={REMOVE_ICON_SIZE}
            />
          </SSIconButton>
        ) : null}
      </SSHStack>
    </SSPressable>
  )
}

const styles = StyleSheet.create({
  avatar: {
    borderRadius: AVATAR_SIZE / 2,
    height: AVATAR_SIZE,
    overflow: 'hidden',
    width: AVATAR_SIZE
  },
  avatarImage: {
    height: AVATAR_SIZE,
    width: AVATAR_SIZE
  },
  badge: {
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  badgeDirect: {
    backgroundColor: Colors.gray[700]
  },
  badgeMutual: {
    backgroundColor: Colors.gray[850],
    borderColor: Colors.gray[700],
    borderWidth: 1
  },
  card: {
    backgroundColor: Colors.gray[925],
    borderColor: Colors.gray[850],
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  meta: {
    flex: 1,
    minWidth: 0
  },
  name: {
    flexShrink: 1
  },
  removeButton: {
    alignItems: 'center',
    height: 32,
    justifyContent: 'center',
    width: 32
  },
  row: {
    width: '100%'
  }
})

export default SSNostrUserSearchRow
