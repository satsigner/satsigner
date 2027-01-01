import { skipToken, useQuery } from '@tanstack/react-query'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { nip19 } from 'nostr-tools'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { toast } from 'sonner-native'

import { NostrAPI, probeIdentityRelays } from '@/api/nostr'
import {
  SSIconChatBubble,
  SSIconNostr,
  SSIconQR,
  SSIconSearch
} from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSButtonActionsGroup from '@/components/SSButtonActionsGroup'
import SSCameraModal from '@/components/SSCameraModal'
import SSIconButton from '@/components/SSIconButton'
import SSNFCModal from '@/components/SSNFCModal'
import SSNostrFeedTabs from '@/components/SSNostrFeedTabs'
import SSNostrHeroCard from '@/components/SSNostrHeroCard'
import SSNostrKeyQRModal from '@/components/SSNostrKeyQRModal'
import SSPaste from '@/components/SSPaste'
import SSText from '@/components/SSText'
import {
  HEADER_CHROME_EDGE_NUDGE,
  HEADER_CHROME_HIT_BOX,
  HEADER_INLINE_ICON_SIZE
} from '@/constants/headerChrome'
import {
  NOSTR_PROFILE_QUERY_STALE_TIME_MS,
  NOSTR_RELAY_REACHABILITY_STALE_TIME_MS
} from '@/constants/nostr'
import { useContentHandler } from '@/hooks/useContentHandler'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { Colors, Layout } from '@/styles'
import type {
  NostrRelayConnectionInfo,
  ZapReceiptInfo
} from '@/types/models/Nostr'
import type { DetectedContent } from '@/utils/contentDetector'
import { canNostrIdentitySignRemotely } from '@/utils/nip46'
import { getPubKeyHexFromNpub, validateNip05 } from '@/utils/nostr'
import {
  getNostrIdentityRelays,
  identityRelayConnectionQueryKey
} from '@/utils/nostrContacts'
import { hasNostrRelaysSelected } from '@/utils/nostrIdentity'
import {
  nostrAccountHref,
  nostrAuthorProfileHref,
  nostrBunkerConnectHref,
  nostrNoteHref,
  nostrScannedContentHref,
  nostrZapDetailHref
} from '@/utils/nostrNavigation'
import { getIdentityProfileUpdate } from '@/utils/nostrProfile'
import { sleep } from '@/utils/time'

// The next screen opens a modal right away, and iOS drops a modal that opens
// while another one is still closing.
const MODAL_CLOSE_MS = 600

type AccountParams = {
  npub: string
}

export default function NostrAccountLanding() {
  const router = useRouter()
  const { npub } = useLocalSearchParams<AccountParams>()
  const { btcPrice, fiatCurrency, privacyMode } = useDisplayPreferences()
  const [npubQrVisible, setNpubQrVisible] = useState(false)

  const identity = useNostrIdentityStore((state) =>
    state.identities.find((i) => i.npub === npub)
  )
  const relays = useNostrIdentityStore((state) => state.relays)
  const updateIdentity = useNostrIdentityStore((state) => state.updateIdentity)

  const effectiveRelays = identity
    ? getNostrIdentityRelays(identity.relays, relays)
    : []

  const relaysSelected = hasNostrRelaysSelected(identity?.relays, relays)
  const isNostrAllowed = useServiceAccess('nostr')
  const relayConnected = isNostrAllowed && identity?.relayConnected === true
  const relaysAvailable = effectiveRelays.length > 0

  const connectionQuery = useQuery({
    enabled: !!identity && relayConnected && relaysAvailable,
    queryFn: () => probeIdentityRelays(effectiveRelays),
    queryKey: identityRelayConnectionQueryKey(npub, effectiveRelays),
    refetchOnWindowFocus: false,
    retry: 0,
    staleTime: NOSTR_RELAY_REACHABILITY_STALE_TIME_MS
  })

  const connectionInfo: NostrRelayConnectionInfo = !identity
    ? { status: 'checking' }
    : !relayConnected
      ? { reason: 'user_disabled', status: 'disconnected' }
      : !relaysAvailable
        ? { reason: 'no_relays', status: 'disconnected' }
        : (connectionQuery.data ?? { status: 'checking' })

  useQuery({
    enabled: !!identity && relayConnected && !!npub && relaysAvailable,
    queryFn: async () => {
      const api = new NostrAPI(effectiveRelays)
      try {
        const profile = await api.fetchKind0(npub)
        if (profile) {
          updateIdentity(npub, getIdentityProfileUpdate(profile))
        }
        api.disconnect()
        return profile
      } catch (error) {
        api.disconnect()
        throw error
      }
    },
    queryKey: ['nostr', 'profile', npub],
    staleTime: NOSTR_PROFILE_QUERY_STALE_TIME_MS
  })

  const pubkeyHex = npub ? getPubKeyHexFromNpub(npub) : null
  const nip05 = identity?.nip05?.trim()

  const { data: nip05Valid } = useQuery({
    queryFn:
      isNostrAllowed && pubkeyHex && nip05
        ? () => validateNip05(pubkeyHex, nip05)
        : skipToken,
    queryKey: ['nostr', 'nip05-valid', npub, nip05],
    staleTime: NOSTR_RELAY_REACHABILITY_STALE_TIME_MS
  })

  function handleFeedRetry() {
    connectionQuery.refetch()
  }

  async function handleConnectUri(connectUri: string) {
    if (!canNostrIdentitySignRemotely(identity)) {
      toast.error(t('nip46.watchOnly'))
      return
    }
    contentHandler.closeCameraModal()
    contentHandler.closeNFCModal()
    contentHandler.closePasteModal()
    await sleep(MODAL_CLOSE_MS)
    router.navigate(nostrBunkerConnectHref(npub, connectUri))
  }

  function handleContentScanned(detected: DetectedContent) {
    if (detected.type === 'nostr_connect') {
      handleConnectUri(detected.cleaned || detected.raw)
      return
    }
    const href = nostrScannedContentHref(npub, detected)
    if (!href) {
      toast.error(t('nostrIdentity.note.invalidContent'))
      return
    }
    router.navigate(href)
  }

  function handleNotePress(payload: {
    id: string
    kind: number
    pubkey: string
  }) {
    const nevent = nip19.neventEncode({
      author: payload.pubkey,
      id: payload.id,
      kind: payload.kind
    })
    router.navigate(nostrNoteHref(npub, nevent))
  }

  function handleAddRelays() {
    router.navigate(nostrAccountHref(npub, 'relays'))
  }

  function handleZapPress(receipt: ZapReceiptInfo) {
    router.navigate(nostrZapDetailHref(npub, receipt.id))
  }

  function handleAuthorPress(authorNpub: string) {
    router.navigate(nostrAuthorProfileHref(npub, authorNpub))
  }

  function handleShowNpubQr() {
    setNpubQrVisible(true)
  }

  function handleCloseNpubQr() {
    setNpubQrVisible(false)
  }

  const contentHandler = useContentHandler({
    context: 'nostr',
    onContentScanned: handleContentScanned,
    receiveHref: nostrAccountHref(npub, 'compose'),
    sendHref: nostrAccountHref(npub, 'send')
  })

  if (!identity) {
    return (
      <SSMainLayout>
        <SSVStack itemsCenter gap="lg" style={styles.emptyContainer}>
          <SSText color="muted">{t('nostrIdentity.account.notFound')}</SSText>
        </SSVStack>
      </SSMainLayout>
    )
  }

  return (
    <SSMainLayout style={{ paddingHorizontal: 0 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <SSHStack
              gap="none"
              style={{ marginRight: -HEADER_CHROME_EDGE_NUDGE }}
            >
              <SSIconButton
                accessibilityLabel={t('nostrIdentity.search.title')}
                style={HEADER_CHROME_HIT_BOX}
                onPress={() =>
                  router.navigate(nostrAccountHref(npub, 'search'))
                }
              >
                <SSIconSearch
                  stroke={Colors.gray[200]}
                  height={HEADER_INLINE_ICON_SIZE}
                  width={HEADER_INLINE_ICON_SIZE}
                />
              </SSIconButton>
              <SSIconButton
                accessibilityLabel={t('common.showQR')}
                style={HEADER_CHROME_HIT_BOX}
                onPress={handleShowNpubQr}
              >
                <SSIconQR
                  color={Colors.gray[200]}
                  height={HEADER_INLINE_ICON_SIZE}
                  width={HEADER_INLINE_ICON_SIZE}
                />
              </SSIconButton>
              <SSIconButton
                accessibilityLabel={t('nostrIdentity.chat.title')}
                style={HEADER_CHROME_HIT_BOX}
                onPress={() => router.navigate(nostrAccountHref(npub, 'chat'))}
              >
                <SSIconChatBubble
                  color={Colors.gray[200]}
                  height={HEADER_INLINE_ICON_SIZE}
                  width={HEADER_INLINE_ICON_SIZE}
                />
              </SSIconButton>
              <SSIconButton
                accessibilityLabel={t('nostrIdentity.settings.title')}
                style={HEADER_CHROME_HIT_BOX}
                onPress={() =>
                  router.navigate(nostrAccountHref(npub, 'settings'))
                }
              >
                <SSIconNostr
                  color={Colors.gray[200]}
                  height={HEADER_INLINE_ICON_SIZE}
                  width={HEADER_INLINE_ICON_SIZE}
                />
              </SSIconButton>
            </SSHStack>
          ),
          headerTitle: ''
        }}
      />
      <SSNostrFeedTabs
        btcPrice={btcPrice}
        fiatCurrency={fiatCurrency}
        header={
          <View>
            <SSNostrHeroCard
              identity={identity}
              configuredRelayCount={effectiveRelays.length}
              connectionInfo={connectionInfo}
              nip05Valid={nip05Valid ?? null}
              privacyMode={privacyMode}
              style={styles.heroProfile}
            />
            {relaysSelected ? null : (
              <View style={styles.actions}>
                <SSButton
                  label={t('nostrIdentity.account.addRelays')}
                  variant="outline"
                  onPress={handleAddRelays}
                  style={styles.addRelaysButton}
                />
              </View>
            )}
            <View style={styles.actions}>
              <SSButtonActionsGroup
                context="nostr"
                nfcAvailable={contentHandler.nfcAvailable}
                onSend={contentHandler.handleSend}
                onPaste={contentHandler.handlePaste}
                onCamera={contentHandler.handleCamera}
                onNFC={contentHandler.handleNFC}
                onReceive={contentHandler.handleReceive}
              />
            </View>
          </View>
        }
        npub={npub}
        privacyMode={privacyMode}
        relayConnected={relayConnected}
        relays={effectiveRelays}
        onNotePress={handleNotePress}
        onRetry={handleFeedRetry}
        onZapPress={handleZapPress}
        onAuthorPress={handleAuthorPress}
      />

      <SSCameraModal
        visible={contentHandler.cameraModalVisible}
        onClose={contentHandler.closeCameraModal}
        onContentScanned={contentHandler.handleContentScanned}
        context="nostr"
        title={t('nostrIdentity.account.scanTitle')}
      />
      <SSNFCModal
        visible={contentHandler.nfcModalVisible}
        onClose={contentHandler.closeNFCModal}
        onContentRead={contentHandler.handleNFCContentRead}
        mode="read"
      />
      <SSPaste
        visible={contentHandler.pasteModalVisible}
        onClose={contentHandler.closePasteModal}
        onContentPasted={contentHandler.handleContentPasted}
        context="nostr"
      />
      <SSNostrKeyQRModal
        value={identity.npub}
        lnAddress={identity.lud16}
        ownerNpub={identity.npub}
        shareable
        visible={npubQrVisible}
        onClose={handleCloseNpubQr}
      />
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  actions: {
    paddingHorizontal: Layout.mainContainer.paddingHorizontal
  },
  addRelaysButton: {
    marginBottom: 10
  },
  emptyContainer: {
    paddingVertical: 60
  },
  heroProfile: {
    paddingBottom: 10,
    paddingTop: 4
  }
})
