import { StyleSheet } from 'react-native'

import SSButton from '@/components/SSButton'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Sizes } from '@/styles'

// Opaque: the banner also lies on top of the bubble chart.
const BANNER_BACKGROUND = '#211C14'

type SSLinkedReceivesBannerProps = {
  receiveCount: number
  onGoBack?: () => void
  onContinue?: () => void
}

/**
 * Privacy-mode-safe warning shown when selected inputs trace back to more than
 * one receive transaction. Never displays amounts, addresses, or labels.
 */
function SSLinkedReceivesBanner({
  receiveCount,
  onGoBack,
  onContinue
}: SSLinkedReceivesBannerProps) {
  if (receiveCount < 2) {
    return null
  }

  return (
    <SSVStack gap="xs" style={styles.banner} testID="linked-receives-banner">
      <SSHStack justifyBetween gap="sm">
        <SSText size="xs" weight="medium" style={styles.title}>
          {t('transaction.build.select.linkedReceivesTitle')}
        </SSText>
      </SSHStack>
      <SSText size="xs" color="muted">
        {t('transaction.build.select.linkedReceivesBody', {
          count: receiveCount
        })}
      </SSText>
      {onGoBack || onContinue ? (
        <SSHStack gap="md">
          {onGoBack ? (
            <SSButton
              variant="ghost"
              label={t('transaction.build.select.linkedReceivesGoBack')}
              style={styles.actionButton}
              textStyle={styles.actionButtonText}
              onPress={onGoBack}
            />
          ) : null}
          {onContinue ? (
            <SSButton
              variant="ghost"
              label={t('transaction.build.select.linkedReceivesContinue')}
              style={styles.actionButton}
              textStyle={styles.actionButtonText}
              onPress={onContinue}
            />
          ) : null}
        </SSHStack>
      ) : null}
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  actionButton: {
    height: 'auto',
    paddingHorizontal: 0,
    paddingVertical: 0,
    width: undefined
  },
  actionButtonText: {
    color: Colors.warning,
    fontSize: Sizes.text.fontSize.sm,
    textDecorationLine: 'underline',
    textTransform: 'none'
  },
  banner: {
    alignSelf: 'stretch',
    backgroundColor: BANNER_BACKGROUND,
    borderBottomColor: 'rgba(245, 194, 107, 0.35)',
    borderBottomWidth: 1,
    paddingHorizontal: '5%',
    paddingVertical: 10
  },
  title: {
    color: Colors.warning,
    flex: 1
  }
})

export default SSLinkedReceivesBanner
