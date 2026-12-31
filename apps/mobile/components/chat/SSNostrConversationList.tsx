import { FlashList } from '@shopify/flash-list'
import type { ListRenderItemInfo } from '@shopify/flash-list'
import { createContext, use, useReducer } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { SSIconChevronDown, SSIconChevronUp } from '@/components/icons'
import SSRemoteImage from '@/components/SSRemoteImage'
import SSText from '@/components/SSText'
import { MS_PER_SECOND } from '@/constants/time'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { NostrChatSenderTrust } from '@/store/nostrChatSettings'
import { Colors, Sizes } from '@/styles'
import type {
  NostrChatConversationItem,
  NostrProfile
} from '@/types/models/Nostr'
import { formatNpub } from '@/utils/format'
import { getSenderRelationship } from '@/utils/nostrChatFilter'
import type { SenderTrustMap } from '@/utils/nostrChatFilter'
import {
  buildConversationGroups,
  formatConversationPreview,
  getConversationGroupKey,
  getConversationKey
} from '@/utils/nostrChatSessions'
import type {
  ConversationGroup,
  LabeledConversation
} from '@/utils/nostrChatSessions'
import { isNonEmptyString } from '@/utils/string'

type OpenConversation = (peerNpub: string, sessionId: string) => void

type SSNostrConversationListProps = {
  conversations: NostrChatConversationItem[]
  followedPubkeys?: ReadonlySet<string> | null
  onOpenPeer: OpenConversation
  ownPubkey?: string | null
  profiles: Record<string, NostrProfile>
  /** Masks session titles. */
  privacyMode?: boolean
  senderTrustByPeer?: SenderTrustMap
}

const OpenPeerContext = createContext<OpenConversation | null>(null)
const CollapsedPeersContext = createContext<ReadonlySet<string>>(new Set())
const ProfilesContext = createContext<Record<string, NostrProfile>>({})
const FollowedPubkeysContext = createContext<ReadonlySet<string> | null>(null)
const OwnPubkeyContext = createContext<string | null>(null)
const SenderTrustContext = createContext<SenderTrustMap>({})
const ToggleCollapsedContext = createContext<
  ((peerPubkey: string) => void) | null
>(null)

const AVATAR_SIZE = 40
const CHEVRON_WIDTH = 12
const CHEVRON_HEIGHT = 6

function formatConversationTime(timestamp: number): string {
  const date = new Date(timestamp * MS_PER_SECOND)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
  return date.toLocaleDateString()
}

function getToggleHint(expanded: boolean): string {
  return expanded
    ? t('nostrIdentity.chat.sessions.collapse')
    : t('nostrIdentity.chat.sessions.expand')
}

function getHeaderStyle({ pressed }: { pressed: boolean }) {
  return [styles.header, pressed && styles.pressed]
}

function getSessionRowStyle({ pressed }: { pressed: boolean }) {
  return [styles.sessionRow, pressed && styles.pressed]
}

function UnreadBadge({ count }: { count: number }) {
  if (count === 0) {
    return null
  }
  return (
    <View style={styles.unreadBadge}>
      <SSText size="xs" style={styles.unreadText}>
        {count}
      </SSText>
    </View>
  )
}

function ConversationMeta({
  lastMessageAt,
  unreadCount
}: {
  lastMessageAt: number
  unreadCount: number
}) {
  return (
    <SSVStack gap="xxs" style={styles.meta}>
      <SSText size="xs" color="muted">
        {formatConversationTime(lastMessageAt)}
      </SSText>
      <UnreadBadge count={unreadCount} />
    </SSVStack>
  )
}

function PeerAvatar({ label, picture }: { label: string; picture?: string }) {
  const isNostrAllowed = useServiceAccess('nostr')
  if (isNostrAllowed && isNonEmptyString(picture)) {
    return (
      <SSRemoteImage uri={picture} style={styles.avatar} resizeMode="cover" />
    )
  }
  return (
    <View style={[styles.avatar, styles.avatarFallback]}>
      <SSText size="md" style={styles.avatarFallbackText}>
        {label.slice(0, 1).toUpperCase()}
      </SSText>
    </View>
  )
}

/** One session inside an expanded peer card. */
function SessionRow({ session }: { session: LabeledConversation }) {
  const onOpenPeer = use(OpenPeerContext)
  const preview = formatConversationPreview(session)

  function handlePress() {
    onOpenPeer?.(session.peerNpub, session.sessionId)
  }

  return (
    <Pressable onPress={handlePress} style={getSessionRowStyle}>
      <View style={styles.bullet} />
      <View style={styles.content}>
        <SSText weight="medium" size="sm" numberOfLines={1}>
          {session.sessionLabel}
        </SSText>
        {isNonEmptyString(preview) ? (
          <SSText size="xs" color="muted" numberOfLines={1}>
            {preview}
          </SSText>
        ) : null}
      </View>
      <ConversationMeta
        lastMessageAt={session.lastMessageAt}
        unreadCount={session.unreadCount}
      />
    </Pressable>
  )
}

function SenderBadge({
  isFollowed,
  trust
}: {
  isFollowed: boolean | null
  trust: NostrChatSenderTrust | null
}) {
  if (trust === 'trusted') {
    return (
      <View style={[styles.senderBadge, styles.senderBadgeTrusted]}>
        <SSText
          size="xxs"
          weight="medium"
          style={styles.senderBadgeTrustedText}
        >
          {t('nostrIdentity.chat.senderTrust.badgeTrusted')}
        </SSText>
      </View>
    )
  }
  if (trust === 'untrusted') {
    return (
      <View style={[styles.senderBadge, styles.senderBadgeUntrusted]}>
        <SSText
          size="xxs"
          weight="medium"
          style={styles.senderBadgeUntrustedText}
        >
          {t('nostrIdentity.chat.senderTrust.badgeUntrusted')}
        </SSText>
      </View>
    )
  }
  if (isFollowed === false) {
    return (
      <View style={[styles.senderBadge, styles.senderBadgeNotFollowing]}>
        <SSText
          size="xxs"
          weight="medium"
          style={styles.senderBadgeNotFollowingText}
        >
          {t('nostrIdentity.chat.senderTrust.badgeNotFollowing')}
        </SSText>
      </View>
    )
  }
  return null
}

/**
 * A peer with one session opens it on press. A peer with several shows a
 * count and expands to list them, the main session first.
 */
function PeerCard({ group }: { group: ConversationGroup }) {
  const { peerNpub, peerPubkey, sessions } = group
  const onOpenPeer = use(OpenPeerContext)
  const collapsedPeers = use(CollapsedPeersContext)
  const toggleCollapsed = use(ToggleCollapsedContext)
  const profile = use(ProfilesContext)[peerNpub]
  const followedPubkeys = use(FollowedPubkeysContext)
  const ownPubkey = use(OwnPubkeyContext)
  const senderTrustByPeer = use(SenderTrustContext)
  const isSelf = ownPubkey !== null && peerPubkey === ownPubkey
  const relationship = isSelf
    ? { isFollowed: null, trust: null }
    : getSenderRelationship(peerPubkey, followedPubkeys, senderTrustByPeer)
  const displayName = profile?.displayName
  const label = displayName ?? formatNpub(peerNpub)
  const [main] = sessions
  const hasSubSessions = sessions.length > 1
  const expanded = hasSubSessions && !collapsedPeers.has(peerPubkey)
  const mainPreview = formatConversationPreview(main)

  function handlePress() {
    if (hasSubSessions) {
      toggleCollapsed?.(peerPubkey)
      return
    }
    onOpenPeer?.(peerNpub, main.sessionId)
  }

  return (
    <View style={styles.card}>
      <Pressable
        onPress={handlePress}
        style={getHeaderStyle}
        accessibilityRole="button"
        accessibilityState={hasSubSessions ? { expanded } : undefined}
        accessibilityHint={hasSubSessions ? getToggleHint(expanded) : undefined}
      >
        <View style={styles.avatarWrap}>
          <PeerAvatar label={label} picture={profile?.picture} />
        </View>
        <View style={styles.content}>
          <View style={styles.titleRow}>
            <SSText weight="medium" numberOfLines={1} style={styles.titleLabel}>
              {label}
            </SSText>
            <SenderBadge
              isFollowed={relationship.isFollowed}
              trust={relationship.trust}
            />
          </View>
          {isNonEmptyString(displayName) ? (
            <SSText size="xs" color="muted">
              {formatNpub(peerNpub)}
            </SSText>
          ) : null}
          {hasSubSessions ? (
            <SSText size="sm" color="muted">
              {t('nostrIdentity.chat.sessions.count', {
                count: sessions.length
              })}
            </SSText>
          ) : (
            <>
              {isNonEmptyString(main.sessionLabel) ? (
                <SSText size="xs" numberOfLines={1}>
                  {main.sessionLabel}
                </SSText>
              ) : null}
              <SSText size="sm" color="muted" numberOfLines={1}>
                {mainPreview}
              </SSText>
            </>
          )}
        </View>
        {hasSubSessions ? (
          <View style={styles.headerAside}>
            <UnreadBadge count={expanded ? 0 : group.unreadCount} />
            {expanded ? (
              <SSIconChevronUp width={CHEVRON_WIDTH} height={CHEVRON_HEIGHT} />
            ) : (
              <SSIconChevronDown
                width={CHEVRON_WIDTH}
                height={CHEVRON_HEIGHT}
              />
            )}
          </View>
        ) : (
          <ConversationMeta
            lastMessageAt={main.lastMessageAt}
            unreadCount={main.unreadCount}
          />
        )}
      </Pressable>
      {expanded ? (
        <View style={styles.sessions}>
          {sessions.map((session) => (
            <SessionRow key={getConversationKey(session)} session={session} />
          ))}
        </View>
      ) : null}
    </View>
  )
}

function renderConversationGroup({
  item
}: ListRenderItemInfo<ConversationGroup>) {
  return <PeerCard group={item} />
}

function getConversationGroupType(group: ConversationGroup): string {
  return group.sessions.length > 1 ? 'sessions' : 'single'
}

function toggleInSet(
  set: ReadonlySet<string>,
  value: string
): ReadonlySet<string> {
  const next = new Set(set)
  if (next.has(value)) {
    next.delete(value)
  } else {
    next.add(value)
  }
  return next
}

export default function SSNostrConversationList({
  conversations,
  followedPubkeys = null,
  onOpenPeer,
  ownPubkey = null,
  profiles,
  privacyMode = false,
  senderTrustByPeer = {}
}: SSNostrConversationListProps) {
  const [collapsedPeers, toggleCollapsed] = useReducer(
    toggleInSet,
    new Set<string>()
  )

  if (conversations.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <SSText center color="muted">
          {t('nostrIdentity.chat.noConversations')}
        </SSText>
      </View>
    )
  }

  return (
    <OpenPeerContext value={onOpenPeer}>
      <CollapsedPeersContext value={collapsedPeers}>
        <ToggleCollapsedContext value={toggleCollapsed}>
          <ProfilesContext value={profiles}>
            <FollowedPubkeysContext value={followedPubkeys}>
              <OwnPubkeyContext value={ownPubkey}>
                <SenderTrustContext value={senderTrustByPeer}>
                  <FlashList
                    data={buildConversationGroups(conversations, privacyMode)}
                    renderItem={renderConversationGroup}
                    getItemType={getConversationGroupType}
                    keyExtractor={getConversationGroupKey}
                    extraData={{
                      collapsedPeers,
                      followedPubkeys,
                      senderTrustByPeer
                    }}
                  />
                </SenderTrustContext>
              </OwnPubkeyContext>
            </FollowedPubkeysContext>
          </ProfilesContext>
        </ToggleCollapsedContext>
      </CollapsedPeersContext>
    </OpenPeerContext>
  )
}

const styles = StyleSheet.create({
  avatar: {
    borderRadius: AVATAR_SIZE / 2,
    height: AVATAR_SIZE,
    width: AVATAR_SIZE
  },
  avatarFallback: {
    alignItems: 'center',
    backgroundColor: Colors.gray[800],
    justifyContent: 'center'
  },
  avatarFallbackText: {
    color: Colors.gray[300]
  },
  avatarWrap: {
    marginRight: 10
  },
  bullet: {
    backgroundColor: Colors.gray[400],
    borderRadius: 2,
    height: 4,
    marginRight: 10,
    width: 4
  },
  card: {
    backgroundColor: Colors.gray[900],
    borderRadius: Sizes.panel.borderRadius,
    marginTop: 8,
    overflow: 'hidden'
  },
  content: {
    flex: 1,
    flexShrink: 1,
    gap: 2
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center'
  },
  header: {
    alignItems: 'center',
    backgroundColor: Colors.gray[850],
    flexDirection: 'row',
    padding: 12
  },
  headerAside: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    marginLeft: 8
  },
  meta: {
    alignItems: 'flex-end',
    marginLeft: 8
  },
  pressed: {
    opacity: 0.7
  },
  senderBadge: {
    borderRadius: 4,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1
  },
  senderBadgeNotFollowing: {
    borderColor: Colors.warning
  },
  senderBadgeNotFollowingText: {
    color: Colors.warning
  },
  senderBadgeTrusted: {
    borderColor: Colors.success
  },
  senderBadgeTrustedText: {
    color: Colors.success
  },
  senderBadgeUntrusted: {
    borderColor: Colors.error
  },
  senderBadgeUntrustedText: {
    color: Colors.error
  },
  sessionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10
  },
  sessions: {
    paddingVertical: 4
  },
  titleLabel: {
    flexShrink: 1
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6
  },
  unreadBadge: {
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderRadius: 10,
    justifyContent: 'center',
    minWidth: 20,
    paddingHorizontal: 5,
    paddingVertical: 1
  },
  unreadText: {
    color: Colors.black,
    fontWeight: '600'
  }
})
