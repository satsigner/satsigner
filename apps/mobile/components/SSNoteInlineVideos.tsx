import * as WebBrowser from 'expo-web-browser'
import { StyleSheet, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import SSNostrVideo from '@/components/SSNostrVideo'
import SSRemoteImage from '@/components/SSRemoteImage'
import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { NostrVideoEmbed } from '@/types/models/Nostr'
import { isSafeHttpUrl } from '@/utils/url'

import SSPressable from './SSPressable'

type SSNoteInlineVideosProps = {
  embeds: NostrVideoEmbed[]
  style?: StyleProp<ViewStyle>
}

function labelForProvider(provider: NostrVideoEmbed['provider']): string {
  switch (provider) {
    case 'youtube': {
      return t('nostrIdentity.feed.videoYoutube')
    }
    case 'vimeo': {
      return t('nostrIdentity.feed.videoVimeo')
    }
    case 'twitch_clip':
    case 'twitch_vod': {
      return t('nostrIdentity.feed.videoTwitch')
    }
    default: {
      return t('nostrIdentity.feed.videoFile')
    }
  }
}

type SSNoteVideoLinkCardProps = {
  embed: NostrVideoEmbed
}

function SSNoteVideoLinkCard({ embed }: SSNoteVideoLinkCardProps) {
  function handleOpen() {
    if (!isSafeHttpUrl(embed.watchUrl)) {
      return
    }
    void WebBrowser.openBrowserAsync(embed.watchUrl)
  }

  return (
    <SSPressable
      activeOpacity={0.7}
      accessibilityLabel={t('nostrIdentity.feed.openVideo')}
      accessibilityRole="button"
      onPress={handleOpen}
    >
      <View style={styles.card}>
        {embed.thumbnailUrl ? (
          <SSRemoteImage
            resizeMode="cover"
            uri={embed.thumbnailUrl}
            style={styles.thumb}
          />
        ) : (
          <View style={[styles.thumb, styles.thumbPlaceholder]}>
            <SSText size="sm" color="muted">
              {labelForProvider(embed.provider)}
            </SSText>
          </View>
        )}
        <View style={styles.overlay}>
          <SSText size="xs" weight="medium" style={styles.overlayTitle}>
            {labelForProvider(embed.provider)}
          </SSText>
          <SSText size="xxs" style={styles.openCta}>
            {t('nostrIdentity.feed.openVideo')}
          </SSText>
        </View>
      </View>
    </SSPressable>
  )
}

function SSNoteInlineVideos({ embeds, style }: SSNoteInlineVideosProps) {
  if (embeds.length === 0) {
    return null
  }

  return (
    <View style={[styles.wrap, style]}>
      {embeds.map((embed) =>
        embed.provider === 'direct' ? (
          <SSNostrVideo key={embed.watchUrl} embed={embed} />
        ) : (
          <SSNoteVideoLinkCard key={embed.watchUrl} embed={embed} />
        )
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 3,
    overflow: 'hidden',
    position: 'relative',
    width: '100%'
  },
  openCta: {
    color: Colors.white,
    opacity: 0.95
  },
  overlay: {
    backgroundColor: 'rgba(0,0,0,0.55)',
    bottom: 0,
    gap: 2,
    left: 0,
    paddingHorizontal: 10,
    paddingVertical: 8,
    position: 'absolute',
    right: 0
  },
  overlayTitle: {
    color: Colors.white
  },
  thumb: {
    backgroundColor: Colors.gray[800],
    minHeight: 160,
    width: '100%'
  },
  thumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  wrap: {
    gap: 8,
    width: '100%'
  }
})

export default SSNoteInlineVideos
