import { skipToken, useQuery } from '@tanstack/react-query'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { nip19 } from 'nostr-tools'
import { useState } from 'react'
import { ActivityIndicator, StyleSheet } from 'react-native'

import { SSIconChatBubble, SSIconQR } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSContactProfileQrOverlay from '@/components/SSContactProfileQrOverlay'
import SSIconButton from '@/components/SSIconButton'
import SSNostrFeedTabs from '@/components/SSNostrFeedTabs'
import SSNostrFollowButton from '@/components/SSNostrFollowButton'
import SSNostrHeroCard from '@/components/SSNostrHeroCard'
import SSNostrKeyQRModal from '@/components/SSNostrKeyQRModal'
import SSNostrZapSheets from '@/components/SSNostrZapSheets'
import SSText from '@/components/SSText'
import {
  HEADER_CHROME_EDGE_NUDGE,
  HEADER_CHROME_HIT_BOX,
  HEADER_INLINE_ICON_SIZE
} from '@/constants/headerChrome'
import { NOSTR_PRIVACY_MASK } from '@/constants/nostr'
import { useNostrContactProfile } from '@/hooks/useNostrContactProfile'
import { useNostrFollowToggle } from '@/hooks/useNostrFollowToggle'
import { useNostrZapFlow } from '@/hooks/useNostrZapFlow'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import { Colors, Layout } from '@/styles'
import type { ZapReceiptInfo } from '@/types/models/Nostr'
import { getPubKeyHexFromNpub, validateNip05 } from '@/utils/nostr'
import {
  buildContactIdentity,
  encodeContactNprofile,
  getContactShareProfileName
} from '@/utils/nostrContactProfile'
import { getNostrIdentityRelays } from '@/utils/nostrContacts'
import {
  nostrAuthorProfileHref,
  nostrChatThreadHref,
  nostrZapDetailHref
} from '@/utils/nostrNavigation'

type ContactParams = {
  npub: string
  targetNpub: string
}

export default function NostrContactProfile() {
  const router = useRouter()
  const { npub, targetNpub } = useLocalSearchParams<ContactParams>()

  const targetPubkeyHex = getPubKeyHexFromNpub(targetNpub ?? '')

  const owner = useNostrIdentityStore((state) =>
    state.identities.find((i) => i.npub === npub)
  )
  const globalRelays = useNostrIdentityStore((state) => state.relays)
  const effectiveRelays = getNostrIdentityRelays(owner?.relays, globalRelays)

  const [openedAt] = useState(Date.now)
  const isNostrAllowed = useServiceAccess('nostr')
  const relayConnected = isNostrAllowed && owner?.relayConnected === true
  const { data: contactProfile, isLoading: isProfileLoading } =
    useNostrContactProfile(targetNpub, effectiveRelays, relayConnected)
  const targetIdentity = buildContactIdentity(
    targetNpub,
    contactProfile,
    openedAt
  )

  const nip05 = targetIdentity.nip05?.trim()
  const { data: nip05Valid } = useQuery({
    queryFn:
      isNostrAllowed && targetPubkeyHex && nip05
        ? () => validateNip05(targetPubkeyHex, nip05)
        : skipToken,
    queryKey: ['nostr', 'nip05-valid', targetNpub, nip05],
    staleTime: 5 * 60_000
  })
  const [qrOverlayVisible, setQrOverlayVisible] = useState(false)
  const [npubQrVisible, setNpubQrVisible] = useState(false)

  const privacyMode = useSettingsStore((state) => state.privacyMode)
  const btcPrice = usePriceStore((state) => state.btcPrice)
  const fiatCurrency = usePriceStore((state) => state.fiatCurrency)

  const zapFlow = useNostrZapFlow({
    identity: owner,
    npub,
    relays: effectiveRelays
  })
  const followToggle = useNostrFollowToggle({
    owner,
    relays: effectiveRelays,
    targetPubkeyHex
  })
  const { paymentMethods } = zapFlow.sheets
  const showZapButton = Boolean(targetIdentity.lud16 && zapFlow.canZap)
  const canMessage = Boolean(
    owner?.nsec && !owner.isWatchOnly && !followToggle.isSelf
  )

  const contactNprofile = targetPubkeyHex
    ? encodeContactNprofile(targetPubkeyHex, effectiveRelays)
    : null

  const lud16Value = targetIdentity.lud16?.trim()

  const shareProfileName = getContactShareProfileName(
    targetIdentity.displayName,
    privacyMode
  )

  function handleOpenQrOverlay() {
    setQrOverlayVisible(true)
  }

  function handleCloseQrOverlay() {
    setQrOverlayVisible(false)
  }

  function handleShowNpubQr() {
    setNpubQrVisible(true)
  }

  function handleCloseNpubQr() {
    setNpubQrVisible(false)
  }

  function handleZap() {
    if (targetPubkeyHex) {
      zapFlow.zapOneTap({
        lud16: targetIdentity.lud16,
        pubkey: targetPubkeyHex
      })
    }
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
    router.navigate({
      params: { nostrUri: nevent, npub },
      pathname: '/signer/nostr/account/[npub]/note'
    })
  }

  function handleZapPress(receipt: ZapReceiptInfo) {
    if (npub) {
      router.navigate(nostrZapDetailHref(npub, receipt.id))
    }
  }

  function handleAuthorPress(authorNpub: string) {
    router.navigate(nostrAuthorProfileHref(npub, authorNpub))
  }

  function handleMessagePress() {
    if (!npub || !targetNpub) {
      return
    }
    router.navigate(nostrChatThreadHref(npub, targetNpub, 'nip17'))
  }

  if (!targetPubkeyHex) {
    return (
      <SSMainLayout>
        <SSVStack itemsCenter gap="lg" style={styles.centered}>
          <SSText color="muted">
            {t('nostrIdentity.contact.invalidNpub')}
          </SSText>
          <SSButton
            label={t('common.back')}
            variant="ghost"
            onPress={() => router.back()}
          />
        </SSVStack>
      </SSMainLayout>
    )
  }

  if (!owner) {
    return (
      <SSMainLayout>
        <SSVStack itemsCenter gap="lg" style={styles.centered}>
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
            <SSHStack gap="none" style={styles.headerActions}>
              {canMessage ? (
                <SSIconButton
                  accessibilityLabel={t('nostrIdentity.contact.message')}
                  style={HEADER_CHROME_HIT_BOX}
                  onPress={handleMessagePress}
                >
                  <SSIconChatBubble
                    color={Colors.gray[200]}
                    height={HEADER_INLINE_ICON_SIZE}
                    width={HEADER_INLINE_ICON_SIZE}
                  />
                </SSIconButton>
              ) : null}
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
            </SSHStack>
          ),
          headerTitle: () => (
            <SSText uppercase>{t('nostrIdentity.contact.title')}</SSText>
          )
        }}
      />

      {isProfileLoading ? (
        <SSVStack itemsCenter gap="md" style={styles.centered}>
          <ActivityIndicator color={Colors.white} size="large" />
        </SSVStack>
      ) : (
        <SSNostrFeedTabs
          header={
            <SSVStack gap="md">
              <SSNostrHeroCard
                about={contactProfile?.about}
                identity={targetIdentity}
                nip05Valid={nip05Valid ?? null}
                privacyMode={privacyMode}
              />
              <SSVStack gap="sm" style={styles.content}>
                {!followToggle.isSelf && !owner.isWatchOnly ? (
                  <SSHStack gap="sm" style={styles.actionRow}>
                    <SSNostrFollowButton
                      disabled={!followToggle.canFollow}
                      isFollowing={followToggle.isFollowing}
                      loading={
                        followToggle.isPending || followToggle.isLoadingFollows
                      }
                      onPress={followToggle.toggleFollow}
                    />
                    {canMessage ? (
                      <SSButton
                        label={t('nostrIdentity.contact.message')}
                        onPress={handleMessagePress}
                        style={styles.halfButton}
                        variant="outline"
                      />
                    ) : null}
                  </SSHStack>
                ) : null}
                <SSHStack gap="sm" style={styles.actionRow}>
                  {showZapButton ? (
                    <SSButton
                      disabled={zapFlow.zapping}
                      gradientType="special"
                      label={
                        zapFlow.zapping
                          ? t('nostrIdentity.note.zapSending')
                          : `${t('nostrIdentity.note.zap')} ${privacyMode ? NOSTR_PRIVACY_MASK : zapFlow.oneTapAmount.toLocaleString()} sats`
                      }
                      onPress={handleZap}
                      style={styles.halfButton}
                      variant="gradient"
                    />
                  ) : null}
                  <SSButton
                    gradientType="special"
                    label={t('nostrIdentity.contact.shareProfile')}
                    onPress={handleOpenQrOverlay}
                    style={
                      showZapButton ? styles.halfButton : styles.fullButton
                    }
                    variant="gradient"
                  />
                </SSHStack>

                {!targetIdentity.lud16 && paymentMethods.length > 0 && (
                  <SSText size="xs" color="muted" center>
                    {t('nostrIdentity.note.zapEndpointNotFound')}
                  </SSText>
                )}
                {paymentMethods.length === 0 && (
                  <SSText color="muted" center size="sm">
                    {t('nostrIdentity.contact.noWallets')}
                  </SSText>
                )}
              </SSVStack>
            </SSVStack>
          }
          btcPrice={btcPrice}
          fiatCurrency={fiatCurrency}
          npub={targetNpub}
          privacyMode={privacyMode}
          relayConnected={relayConnected}
          relays={effectiveRelays}
          onNotePress={handleNotePress}
          onZapPress={handleZapPress}
          onAuthorPress={handleAuthorPress}
        />
      )}

      <SSNostrZapSheets
        {...zapFlow.sheets}
        btcPrice={btcPrice}
        fiatCurrency={fiatCurrency}
        privacyMode={privacyMode}
      />

      {qrOverlayVisible ? (
        <SSContactProfileQrOverlay
          contactNprofile={contactNprofile}
          lud16={lud16Value}
          onClose={handleCloseQrOverlay}
          shareProfileName={shareProfileName}
          targetNpub={targetNpub}
          visible
        />
      ) : null}

      <SSNostrKeyQRModal
        value={targetNpub}
        lnAddress={lud16Value}
        ownerNpub={npub}
        shareable
        visible={npubQrVisible}
        onClose={handleCloseNpubQr}
      />
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  actionRow: {
    width: '100%'
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 48
  },
  content: {
    paddingHorizontal: Layout.mainContainer.paddingHorizontal
  },
  fullButton: {
    flex: 1,
    minWidth: 0
  },
  halfButton: {
    flex: 1,
    minWidth: 0
  },
  headerActions: {
    marginRight: -HEADER_CHROME_EDGE_NUDGE
  }
})
