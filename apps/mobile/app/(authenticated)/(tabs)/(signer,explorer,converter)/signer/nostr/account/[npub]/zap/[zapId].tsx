import { useQuery } from '@tanstack/react-query'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { nip19 } from 'nostr-tools'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View
} from 'react-native'

import { NostrAPI } from '@/api/nostr'
import SSButton from '@/components/SSButton'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSNostrSourceBanner from '@/components/SSNostrSourceBanner'
import SSNoteInlineImages from '@/components/SSNoteInlineImages'
import SSNoteInlineVideos from '@/components/SSNoteInlineVideos'
import SSRemoteImage from '@/components/SSRemoteImage'
import SSText from '@/components/SSText'
import { NOSTR_PRIVACY_MASK } from '@/constants/nostr'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { useSettingsStore } from '@/store/settings'
import { Colors } from '@/styles'
import type { ZapReceiptInfo } from '@/types/models/Nostr'
import { formatNostrCardDate, formatNpub } from '@/utils/format'
import { getPubKeyHexFromNpub } from '@/utils/nostr'
import {
  getNostrContactsRelaysKey,
  getNostrIdentityRelays
} from '@/utils/nostrContacts'
import { getNostrErrorCode } from '@/utils/nostrErrorMessage'
import { isNostrRelayUnavailableError } from '@/utils/nostrFeed'
import { nostrContactProfileHref, nostrNoteHref } from '@/utils/nostrNavigation'
import { extractImageUrlsFromNote } from '@/utils/nostrNoteMedia'
import { extractVideoEmbedsFromNote } from '@/utils/nostrNoteVideoUrls'
import { enrichZapReceipts, fetchZapReceiptById } from '@/utils/nostrZap'

type ZapParams = {
  npub: string
  zapId: string
}

type LoadState = 'loading' | 'error' | 'ready'

// A receipt query that cannot run (no identity, key or relays) never leaves
// pending in TanStack v5, so it must read as an error rather than loading.
function getZapLoadState(
  canLoad: boolean,
  query: { isPending: boolean; isError: boolean }
): LoadState {
  if (!canLoad || query.isError) {
    return 'error'
  }
  return query.isPending ? 'loading' : 'ready'
}

type ReferencedNotePreview = {
  content: string
  tags: string[][]
}

export default function NostrZapDetail() {
  const router = useRouter()
  const { npub, zapId } = useLocalSearchParams<ZapParams>()
  const relays = useNostrIdentityStore((state) => state.relays)
  const identity = useNostrIdentityStore((state) =>
    state.identities.find((i) => i.npub === npub)
  )
  const privacyMode = useSettingsStore((state) => state.privacyMode)

  const effectiveRelays = getNostrIdentityRelays(identity?.relays, relays)
  const relaysKey = getNostrContactsRelaysKey(effectiveRelays)
  const profileHex = npub ? getPubKeyHexFromNpub(npub) : null

  const isNostrAllowed = useServiceAccess('nostr')
  const canLoadReceipt =
    isNostrAllowed &&
    !!npub &&
    !!zapId &&
    !!identity &&
    !!profileHex &&
    effectiveRelays.length > 0
  const receiptQuery = useQuery({
    enabled: canLoadReceipt,
    queryFn: async () => {
      const r = await fetchZapReceiptById(zapId, profileHex, effectiveRelays)
      if (!r) {
        throw new Error('Zap receipt not found')
      }
      const [enriched] = await enrichZapReceipts([r], effectiveRelays)
      return enriched ?? r
    },
    queryKey: ['nostr', 'zap-receipt', npub, zapId, relaysKey]
  })

  const receipt = receiptQuery.data ?? null

  const referencedNoteQuery = useQuery({
    enabled:
      isNostrAllowed &&
      !!receipt?.zappedEventId &&
      !!identity &&
      effectiveRelays.length > 0,
    queryFn: async () => {
      const zappedEventId = receipt?.zappedEventId
      if (!zappedEventId) {
        return null
      }
      const ev = await NostrAPI.fetchEventFromRelays(
        zappedEventId,
        effectiveRelays
      )
      if (!ev) {
        return null
      }
      const content = ev.content ?? ''
      const tags = ev.tags ?? []
      const imageCount = extractImageUrlsFromNote(content, tags).length
      const videoCount = extractVideoEmbedsFromNote(content, tags).length
      if (!content.trim() && imageCount === 0 && videoCount === 0) {
        return null
      }
      return { content, tags } satisfies ReferencedNotePreview
    },
    queryKey: [
      'nostr',
      'zap-referenced-note',
      receipt?.zappedEventId,
      relaysKey
    ]
  })

  const referencedNote = referencedNoteQuery.data ?? null

  const loadState = getZapLoadState(canLoadReceipt, receiptQuery)

  async function handleOpenReferencedNote() {
    if (!receipt?.zappedEventId || !npub || !identity) {
      return
    }
    const note = await NostrAPI.fetchEventFromRelays(
      receipt.zappedEventId,
      effectiveRelays
    )
    if (!note) {
      return
    }

    const nevent = nip19.neventEncode({
      author: note.pubkey,
      id: receipt.zappedEventId,
      kind: note.kind
    })
    router.navigate(nostrNoteHref(npub, nevent))
  }

  const allPreviewImageUrls =
    referencedNote === null
      ? []
      : extractImageUrlsFromNote(referencedNote.content, referencedNote.tags)

  const previewImageUrls = privacyMode ? [] : allPreviewImageUrls.slice(0, 6)

  const allPreviewVideoEmbeds =
    referencedNote === null
      ? []
      : extractVideoEmbedsFromNote(referencedNote.content, referencedNote.tags)

  const previewVideoEmbeds = privacyMode
    ? []
    : allPreviewVideoEmbeds.slice(0, 4)

  const counterpartyProfile = getCounterpartyProfile(receipt)

  const counterpartyNpub = encodeCounterpartyNpub(
    counterpartyProfile?.pubkeyHex
  )

  if (!identity) {
    return (
      <SSMainLayout>
        <SSVStack itemsCenter gap="lg" style={styles.empty}>
          <SSText color="muted">{t('nostrIdentity.account.notFound')}</SSText>
        </SSVStack>
      </SSMainLayout>
    )
  }

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('nostrIdentity.zapDetail.title')}</SSText>
          )
        }}
      />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {loadState === 'loading' ? (
          <ActivityIndicator color={Colors.white} style={styles.loader} />
        ) : null}
        {loadState === 'error' || (loadState === 'ready' && !receipt) ? (
          <SSText color="muted">
            {t('nostrIdentity.zapDetail.loadError')}
          </SSText>
        ) : null}
        {isNostrRelayUnavailableError(receiptQuery.error) ? (
          <SSNostrSourceBanner
            error={getNostrErrorCode(receiptQuery.error)}
            onRetry={receiptQuery.refetch}
            retrying={receiptQuery.isRefetching}
            source={receipt ? 'cache' : undefined}
          />
        ) : null}
        {loadState === 'ready' && receipt ? (
          <SSVStack gap="md">
            {counterpartyProfile && counterpartyNpub ? (
              <SSVStack gap="sm" style={styles.profileCard}>
                <SSText size="xxs" color="muted" uppercase>
                  {receipt.direction === 'incoming'
                    ? t('nostrIdentity.zapDetail.profileIncoming')
                    : t('nostrIdentity.zapDetail.profileOutgoing')}
                </SSText>
                <Pressable
                  disabled={!npub || !counterpartyNpub || privacyMode}
                  onPress={() =>
                    npub &&
                    counterpartyNpub &&
                    router.navigate(
                      nostrContactProfileHref(npub, counterpartyNpub)
                    )
                  }
                >
                  <SSVStack gap="sm">
                    <SSHStack gap="md" style={styles.profileRow}>
                      {privacyMode ? (
                        <View
                          style={[
                            styles.profileAvatar,
                            styles.profileAvatarPlaceholder
                          ]}
                        />
                      ) : counterpartyProfile.picture ? (
                        <SSRemoteImage
                          uri={counterpartyProfile.picture}
                          style={styles.profileAvatar}
                        />
                      ) : (
                        <View
                          style={[
                            styles.profileAvatar,
                            styles.profileAvatarPlaceholder
                          ]}
                        >
                          <SSText size="lg" weight="bold">
                            {(
                              counterpartyProfile.name?.[0] ||
                              counterpartyNpub[5] ||
                              '?'
                            ).toUpperCase()}
                          </SSText>
                        </View>
                      )}
                      <SSText
                        size="md"
                        weight="medium"
                        style={styles.profileMeta}
                      >
                        {privacyMode
                          ? NOSTR_PRIVACY_MASK
                          : counterpartyProfile.name?.trim() || '—'}
                      </SSText>
                    </SSHStack>
                    <SSVStack gap="xs">
                      <SSVStack gap="xxs">
                        <SSText size="xxs" color="muted" uppercase>
                          {t('nostrIdentity.keys.npub')}
                        </SSText>
                        {privacyMode ? (
                          <SSText size="xs" type="mono" color="muted">
                            {NOSTR_PRIVACY_MASK}
                          </SSText>
                        ) : (
                          <SSClipboardCopy text={counterpartyNpub}>
                            <SSText size="xs" type="mono" color="muted">
                              {formatNpub(counterpartyNpub, 'lg')}
                            </SSText>
                          </SSClipboardCopy>
                        )}
                      </SSVStack>
                      <SSVStack gap="xxs">
                        <SSText size="xxs" color="muted" uppercase>
                          {t('nostrIdentity.profile.nip05')}
                        </SSText>
                        {privacyMode ? (
                          <SSText size="sm" color="muted">
                            {NOSTR_PRIVACY_MASK}
                          </SSText>
                        ) : counterpartyProfile.nip05?.trim() ? (
                          <SSClipboardCopy
                            text={counterpartyProfile.nip05.trim()}
                          >
                            <SSText size="sm" color="muted">
                              {counterpartyProfile.nip05.trim()}
                            </SSText>
                          </SSClipboardCopy>
                        ) : (
                          <SSText size="sm" color="muted">
                            {t('nostrIdentity.account.nip05NotSet')}
                          </SSText>
                        )}
                      </SSVStack>
                      <SSVStack gap="xxs">
                        <SSText size="xxs" color="muted" uppercase>
                          {t('nostrIdentity.profile.lud16')}
                        </SSText>
                        {privacyMode ? (
                          <SSText size="sm" color="muted">
                            {NOSTR_PRIVACY_MASK}
                          </SSText>
                        ) : counterpartyProfile.lud16?.trim() ? (
                          <SSClipboardCopy
                            text={counterpartyProfile.lud16.trim()}
                          >
                            <SSText size="sm" color="white">
                              {counterpartyProfile.lud16.trim()}
                            </SSText>
                          </SSClipboardCopy>
                        ) : (
                          <SSText size="sm" color="muted">
                            {t('nostrIdentity.account.lud16NotSet')}
                          </SSText>
                        )}
                      </SSVStack>
                    </SSVStack>
                  </SSVStack>
                </Pressable>
              </SSVStack>
            ) : null}
            <SSVStack gap="xs">
              <SSText size="xxs" color="muted" uppercase>
                {t('nostrIdentity.zapDetail.amount')}
              </SSText>
              <SSText
                size="lg"
                weight="bold"
                style={
                  receipt.direction === 'incoming'
                    ? styles.amountIncoming
                    : undefined
                }
              >
                {receipt.amountSats} sats
              </SSText>
            </SSVStack>

            <SSVStack gap="xs">
              <SSText size="xxs" color="muted" uppercase>
                {t('nostrIdentity.zapDetail.directionLabel')}
              </SSText>
              <SSText size="sm" weight="medium">
                {receipt.direction === 'incoming'
                  ? t('nostrIdentity.zapDetail.direction.incoming')
                  : t('nostrIdentity.zapDetail.direction.outgoing')}
              </SSText>
            </SSVStack>

            <SSVStack gap="xs">
              <SSText size="xxs" color="muted" uppercase>
                {t('nostrIdentity.zapDetail.eventId')}
              </SSText>
              <SSText type="mono" size="xs" color="muted">
                {receipt.id}
              </SSText>
            </SSVStack>

            <SSVStack gap="xs">
              <SSText size="xxs" color="muted" uppercase>
                {t('nostrIdentity.zapDetail.time')}
              </SSText>
              <SSText size="sm">
                {formatNostrCardDate(receipt.createdAt)}
              </SSText>
            </SSVStack>

            {receipt.comment ? (
              <SSVStack gap="xs">
                <SSText size="xxs" color="muted" uppercase>
                  {t('nostrIdentity.zapDetail.comment')}
                </SSText>
                <SSText size="sm">{receipt.comment}</SSText>
              </SSVStack>
            ) : null}

            {receipt.zappedEventId ? (
              <SSVStack gap="sm">
                <SSText size="xxs" color="muted" uppercase>
                  {t('nostrIdentity.zapDetail.referenceNote')}
                </SSText>
                <SSText type="mono" size="xs" color="muted">
                  {receipt.zappedEventId}
                </SSText>
                {referencedNote ? (
                  <SSVStack gap="xs">
                    <SSText size="xxs" color="muted" uppercase>
                      {t('nostrIdentity.zapDetail.notePreview')}
                    </SSText>
                    {referencedNote.content.trim().length > 0 ? (
                      <SSText size="sm" numberOfLines={14}>
                        {privacyMode
                          ? NOSTR_PRIVACY_MASK
                          : referencedNote.content}
                      </SSText>
                    ) : privacyMode &&
                      (allPreviewImageUrls.length > 0 ||
                        allPreviewVideoEmbeds.length > 0) ? (
                      <SSText size="sm" color="muted">
                        {t('nostrIdentity.feed.hiddenInPrivacyMode')}
                      </SSText>
                    ) : null}
                    {previewImageUrls.length > 0 ? (
                      <SSNoteInlineImages
                        uris={previewImageUrls}
                        style={
                          referencedNote.content.trim().length > 0
                            ? styles.noteImagesBelowText
                            : styles.noteImagesNoText
                        }
                      />
                    ) : null}
                    {previewVideoEmbeds.length > 0 ? (
                      <SSNoteInlineVideos
                        embeds={previewVideoEmbeds}
                        style={
                          referencedNote.content.trim().length > 0 ||
                          previewImageUrls.length > 0
                            ? styles.noteImagesBelowText
                            : styles.noteImagesNoText
                        }
                      />
                    ) : null}
                  </SSVStack>
                ) : null}
                <SSButton
                  label={t('nostrIdentity.zapDetail.viewNote')}
                  onPress={() => {
                    void handleOpenReferencedNote()
                  }}
                  variant="gradient"
                  gradientType="special"
                />
              </SSVStack>
            ) : null}
            {receipt.rawEventJson ? (
              <SSVStack gap="xs">
                <SSText size="xxs" color="muted" uppercase>
                  {t('nostrIdentity.zapDetail.receiptJson')}
                </SSText>
                <SSText type="mono" size="xxs" color="muted">
                  {receipt.rawEventJson}
                </SSText>
              </SSVStack>
            ) : null}
          </SSVStack>
        ) : null}
      </ScrollView>
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  amountIncoming: {
    color: Colors.success
  },
  empty: {
    paddingVertical: 60
  },
  loader: {
    marginVertical: 24
  },
  noteImagesBelowText: {
    marginTop: 12
  },
  noteImagesNoText: {
    marginTop: 0
  },
  profileAvatar: {
    borderRadius: 24,
    height: 48,
    width: 48
  },
  profileAvatarPlaceholder: {
    alignItems: 'center',
    backgroundColor: Colors.gray[800],
    justifyContent: 'center'
  },
  profileCard: {
    backgroundColor: Colors.gray[925],
    borderColor: Colors.gray[800],
    borderRadius: 5,
    borderWidth: 1,
    padding: 16
  },
  profileMeta: {
    flex: 1,
    flexShrink: 1
  },
  profileRow: {
    alignItems: 'center'
  },
  scrollContent: {
    paddingBottom: 24,
    paddingTop: 16
  }
})

function getCounterpartyProfile(receipt: ZapReceiptInfo | null) {
  if (!receipt) {
    return null
  }
  if (receipt.direction === 'incoming') {
    return {
      lud16: receipt.senderLud16,
      name: receipt.senderName,
      nip05: receipt.senderNip05,
      picture: receipt.senderPicture,
      pubkeyHex: receipt.senderPubkey
    }
  }
  if (!receipt.recipientPubkey) {
    return null
  }
  return {
    lud16: receipt.recipientLud16,
    name: receipt.recipientName,
    nip05: receipt.recipientNip05,
    picture: receipt.recipientPicture,
    pubkeyHex: receipt.recipientPubkey
  }
}

function encodeCounterpartyNpub(pubkeyHex: string | undefined): string {
  if (!pubkeyHex) {
    return ''
  }
  try {
    return nip19.npubEncode(pubkeyHex)
  } catch {
    return ''
  }
}
