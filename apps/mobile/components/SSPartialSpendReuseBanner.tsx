import { StyleSheet } from 'react-native'

import SSButton from '@/components/SSButton'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Sizes } from '@/styles'
import type { PartialSpendReuseWarning } from '@/utils/addressExposure'

// Opaque: the banner also lies on top of the bubble chart.
const BANNER_BACKGROUND = '#211C14'

type SSPartialSpendReuseBannerProps = {
  warnings: PartialSpendReuseWarning[]
  onSelectAllOnAddresses?: () => void
}

function SSPartialSpendReuseBanner({
  warnings,
  onSelectAllOnAddresses
}: SSPartialSpendReuseBannerProps) {
  if (warnings.length === 0) {
    return null
  }

  const totalUnselected = warnings.reduce(
    (sum, item) => sum + item.unselectedCount,
    0
  )

  return (
    <SSVStack gap="xs" style={styles.banner}>
      <SSHStack justifyBetween gap="sm">
        <SSText size="xs" weight="medium" style={styles.title}>
          {t('transaction.build.select.partialReuseTitle')}
        </SSText>
        {onSelectAllOnAddresses ? (
          <SSButton
            variant="ghost"
            label={t('transaction.build.select.selectAllOnAddress')}
            style={styles.actionButton}
            textStyle={styles.actionButtonText}
            onPress={onSelectAllOnAddresses}
          />
        ) : null}
      </SSHStack>
      <SSText size="xs" color="muted">
        {warnings.length === 1
          ? t('transaction.build.select.partialReuseSingle', {
              count: totalUnselected
            })
          : t('transaction.build.select.partialReuseMultiple', {
              addresses: warnings.length,
              count: totalUnselected
            })}
      </SSText>
      {onSelectAllOnAddresses ? null : (
        <SSText size="xs" color="muted">
          {t('transaction.build.select.partialReuseExcluded')}
        </SSText>
      )}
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

export default SSPartialSpendReuseBanner
