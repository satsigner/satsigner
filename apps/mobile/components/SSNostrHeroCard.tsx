import { LinearGradient } from 'expo-linear-gradient'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import SSIconCheckCircleThin from '@/components/icons/SSIconCheckCircleThin'
import SSIconCircleXThin from '@/components/icons/SSIconCircleXThin'
import SSIconLightning from '@/components/icons/SSIconLightning'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSFullscreenImageViewer from '@/components/SSFullscreenImageViewer'
import SSPressable from '@/components/SSPressable'
import SSRemoteImage from '@/components/SSRemoteImage'
import SSText from '@/components/SSText'
import { NOSTR_PRIVACY_MASK } from '@/constants/nostr'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type {
  NostrIdentity,
  NostrRelayConnectionInfo
} from '@/types/models/Nostr'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import { formatNpub } from '@/utils/format'
import { generateColorFromNpub } from '@/utils/nostr'
import { nostrConnectedDetail } from '@/utils/nostrIdentity'
import { nostrAccountHref } from '@/utils/nostrNavigation'

function disconnectReasonLabel(
  reason?: NostrRelayConnectionInfo['reason']
): string {
  switch (reason) {
    case 'no_internet': {
      return t('nostrIdentity.account.relayNoInternet')
    }
    case 'no_relays': {
      return t('nostrIdentity.account.relayNoRelays')
    }
    case 'all_failed': {
      return t('nostrIdentity.account.relayAllFailed')
    }
    case 'user_disabled': {
      return t('nostrIdentity.account.relayUserDisabled')
    }
    default: {
      return t('nostrIdentity.account.relayDisconnected')
    }
  }
}

function formatRelayUrl(url: string): string {
  return url.replace(/^wss?:\/\//, '').replace(/\/$/, '')
}

function buildDisconnectLabel(info: NostrRelayConnectionInfo): string {
  const reason = disconnectReasonLabel(info.reason)
  if (info.reason !== 'all_failed' || !info.relayDetails) {
    return reason
  }
  const failed = info.relayDetails.filter((r) => !r.connected && r.error)
  if (failed.length === 0) {
    return reason
  }
  const details = failed
    .map((r) => `${formatRelayUrl(r.url)}: ${r.error}`)
    .join(' · ')
  return `${reason} — ${details}`
}

function buildConnectedLabel(
  info: NostrRelayConnectionInfo,
  configuredCount: number
): string {
  return nostrConnectedDetail(info, configuredCount)
}

type SSNostrHeroCardProps = {
  about?: string
  identity: NostrIdentity
  configuredRelayCount?: number
  connectionInfo?: NostrRelayConnectionInfo
  nip05Valid?: boolean | null
  privacyMode: DisplayPreferences['privacyMode']
  style?: StyleProp<ViewStyle>
}

function SSNostrHeroCard({
  about,
  identity,
  configuredRelayCount = 0,
  connectionInfo,
  nip05Valid,
  privacyMode,
  style
}: SSNostrHeroCardProps) {
  const { push } = useRouter()
  const [expandedImageUri, setExpandedImageUri] = useState<string | null>(null)
  const isNostrAllowed = useServiceAccess('nostr')
  const nip05Value = identity.nip05?.trim()
  const lud16Value = identity.lud16?.trim()
  const aboutValue = about?.trim()
  const npubColor = generateColorFromNpub(identity.npub)
  const profileImages = [
    ...(identity.picture ? [identity.picture] : []),
    ...(identity.banner ? [identity.banner] : [])
  ]

  return (
    <View style={[styles.container, style]}>
      <View style={styles.bannerWrap}>
        {isNostrAllowed && !privacyMode && identity.banner ? (
          <SSPressable
            accessibilityRole="imagebutton"
            onPress={() => setExpandedImageUri(identity.banner ?? null)}
          >
            <SSRemoteImage
              uri={identity.banner}
              style={[styles.banner, styles.bannerImage]}
              resizeMode="cover"
            />
          </SSPressable>
        ) : (
          <View style={styles.bannerPlaceholder} />
        )}
        <LinearGradient
          colors={['#0A0A0A', 'rgba(10,10,10,0.7)', 'rgba(10,10,10,0)']}
          style={styles.bannerGradientTop}
          pointerEvents="none"
        />
        <LinearGradient
          colors={[
            'rgba(10,10,10,0)',
            'rgba(10,10,10,0.6)',
            'rgba(10,10,10,0.9)',
            '#0A0A0A'
          ]}
          style={styles.bannerGradientBottom}
          pointerEvents="none"
        />
      </View>
      <View style={styles.bannerSpacer} />
      <View style={styles.avatarContainer}>
        {privacyMode ? (
          <View style={[styles.avatar, styles.avatarPlaceholder]} />
        ) : isNostrAllowed && identity.picture ? (
          <SSPressable
            accessibilityRole="imagebutton"
            onPress={() => setExpandedImageUri(identity.picture ?? null)}
          >
            <SSRemoteImage uri={identity.picture} style={styles.avatar} />
          </SSPressable>
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder]}>
            <SSText size="4xl" weight="bold">
              {(identity.displayName ?? identity.npub)?.[0]?.toUpperCase() ??
                'N'}
            </SSText>
          </View>
        )}
      </View>
      <SSVStack itemsCenter gap="xxs" style={styles.metaBlock}>
        <SSText size="xl" weight="medium">
          {privacyMode ? NOSTR_PRIVACY_MASK : identity.displayName || 'Unnamed'}
        </SSText>
        <SSClipboardCopy text={identity.npub}>
          <SSHStack gap="xs" style={{ alignItems: 'center' }}>
            <View
              style={[styles.npubColorDot, { backgroundColor: npubColor }]}
            />
            <SSText size="xs" type="mono" color="muted">
              {formatNpub(identity.npub, 'md')}
            </SSText>
          </SSHStack>
        </SSClipboardCopy>
        {privacyMode ? (
          <SSText center color="muted" size="sm">
            {NOSTR_PRIVACY_MASK}
          </SSText>
        ) : nip05Value ? (
          <SSClipboardCopy text={nip05Value}>
            <SSHStack gap="xs" style={{ alignItems: 'center' }}>
              {nip05Valid === true && (
                <SSIconCheckCircleThin
                  width={12}
                  height={12}
                  color={Colors.mainGreen}
                />
              )}
              {nip05Valid === false && (
                <SSIconCircleXThin
                  width={12}
                  height={12}
                  color={Colors.mainRed}
                />
              )}
              <SSText size="sm" color="muted">
                {nip05Value}
              </SSText>
            </SSHStack>
          </SSClipboardCopy>
        ) : (
          <SSText center color="muted" size="sm" style={styles.metaPlaceholder}>
            {t('nostrIdentity.account.nip05NotSet')}
          </SSText>
        )}
        {privacyMode ? (
          <SSText center color="muted" size="sm">
            {NOSTR_PRIVACY_MASK}
          </SSText>
        ) : lud16Value ? (
          <SSClipboardCopy text={lud16Value}>
            <SSHStack gap="xs" style={{ alignItems: 'center' }}>
              <SSIconLightning
                width={8}
                height={10}
                stroke={Colors.gray[300]}
                strokeWidth={1.5}
              />
              <SSText size="sm" color="muted">
                {lud16Value}
              </SSText>
            </SSHStack>
          </SSClipboardCopy>
        ) : (
          <SSText center color="muted" size="sm" style={styles.metaPlaceholder}>
            {t('nostrIdentity.account.lud16NotSet')}
          </SSText>
        )}
        {connectionInfo ? (
          <SSPressable
            accessibilityRole="link"
            onPress={() => push(nostrAccountHref(identity.npub, 'relays'))}
          >
            <SSText
              center
              size="xs"
              color={connectionInfo.status === 'connected' ? 'white' : 'muted'}
              style={
                connectionInfo.status === 'connected'
                  ? styles.relayTagConnected
                  : connectionInfo.status === 'checking'
                    ? styles.relayTagChecking
                    : styles.relayTagLink
              }
            >
              {connectionInfo.status === 'checking'
                ? t('nostrIdentity.account.relayChecking')
                : connectionInfo.status === 'connected'
                  ? buildConnectedLabel(connectionInfo, configuredRelayCount)
                  : buildDisconnectLabel(connectionInfo)}
            </SSText>
          </SSPressable>
        ) : null}
        {!privacyMode && aboutValue ? (
          <SSText
            center
            color="muted"
            numberOfLines={3}
            size="sm"
            style={styles.aboutText}
          >
            {aboutValue}
          </SSText>
        ) : null}
        {identity.isWatchOnly && (
          <SSText size="xs" color="muted" uppercase>
            watch only
          </SSText>
        )}
      </SSVStack>
      <SSFullscreenImageViewer
        uri={expandedImageUri}
        uris={profileImages}
        visible={expandedImageUri !== null}
        onClose={() => setExpandedImageUri(null)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  aboutText: {
    lineHeight: 19,
    marginTop: 4,
    paddingHorizontal: 8
  },
  avatar: {
    borderColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 40,
    borderWidth: 1.5,
    height: 80,
    width: 80
  },
  avatarContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
    top: 20
  },
  avatarPlaceholder: {
    alignItems: 'center',
    backgroundColor: Colors.gray[800],
    justifyContent: 'center'
  },
  banner: {
    height: 160,
    width: '100%'
  },
  bannerGradientBottom: {
    bottom: 0,
    height: 60,
    left: 0,
    position: 'absolute',
    right: 0
  },
  bannerGradientTop: {
    height: 40,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  bannerImage: {
    opacity: 0.65
  },
  bannerPlaceholder: {
    backgroundColor: Colors.gray[850],
    height: 160,
    width: '100%'
  },
  bannerSpacer: {
    height: 80
  },
  bannerWrap: {
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
    top: 0
  },
  container: {
    alignItems: 'center',
    paddingBottom: 12
  },
  metaBlock: {
    paddingHorizontal: '6%',
    paddingTop: 28,
    width: '100%'
  },
  metaPlaceholder: {
    opacity: 0.55
  },
  npubColorDot: {
    borderRadius: 3,
    height: 6,
    width: 6
  },
  relayTagChecking: {
    opacity: 0.75
  },
  relayTagConnected: {
    color: Colors.mainGreen,
    opacity: 0.55
  },
  relayTagLink: {
    textDecorationLine: 'underline'
  }
})

export default SSNostrHeroCard
