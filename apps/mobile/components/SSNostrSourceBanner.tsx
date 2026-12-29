import { StyleSheet, View } from 'react-native'

import SSButton from '@/components/SSButton'
import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { NostrDataSource, NostrErrorCode } from '@/types/models/Nostr'
import { getNostrErrorMessageForCode } from '@/utils/nostrErrorMessage'

type SSNostrSourceBannerProps = {
  error?: NostrErrorCode
  onRetry?: () => void
  retrying?: boolean
  /** Where the data on screen comes from; leave out when there is none. */
  source?: NostrDataSource
}

function SSNostrSourceBanner({
  error,
  onRetry,
  retrying = false,
  source
}: SSNostrSourceBannerProps) {
  const sourceLabel =
    source && source !== 'relay' ? t(`nostrErrors.source.${source}`) : null

  if (!sourceLabel && !error) {
    return null
  }

  return (
    <View style={styles.container}>
      {sourceLabel ? (
        <SSText center style={styles.text}>
          {sourceLabel}
        </SSText>
      ) : null}
      {error ? (
        <SSText center size="xs" style={styles.text}>
          {getNostrErrorMessageForCode(error)}
        </SSText>
      ) : null}
      {onRetry ? (
        <SSButton
          label={t('nostrErrors.source.retry')}
          loading={retrying}
          onPress={onRetry}
          variant="subtle"
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10
  },
  text: {
    color: Colors.warning
  }
})

export default SSNostrSourceBanner
