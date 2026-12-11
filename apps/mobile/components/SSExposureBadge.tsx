import { StyleSheet, View } from 'react-native'

import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { AddressExposureRisk } from '@/utils/addressExposure'

type SSExposureBadgeProps = {
  risk: AddressExposureRisk
  compact?: boolean
}

function getRiskLabel(risk: AddressExposureRisk): string {
  if (risk === 'danger') {
    return t('address.exposure.badge.danger')
  }
  if (risk === 'latent') {
    return t('address.exposure.badge.latent')
  }
  return t('address.exposure.badge.reused')
}

function SSExposureBadge({ risk, compact = false }: SSExposureBadgeProps) {
  if (risk === 'clean') {
    return null
  }

  return (
    <View
      style={[
        styles.badge,
        compact ? styles.badgeCompact : undefined,
        risk === 'danger'
          ? styles.badgeDanger
          : risk === 'latent'
            ? styles.badgeLatent
            : styles.badgeReused
      ]}
    >
      <SSText
        uppercase
        size="xxs"
        weight="medium"
        style={
          risk === 'danger'
            ? styles.textDanger
            : risk === 'latent'
              ? styles.textLatent
              : styles.textReused
        }
      >
        {getRiskLabel(risk)}
      </SSText>
    </View>
  )
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 4,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  badgeCompact: {
    paddingHorizontal: 5,
    paddingVertical: 1
  },
  badgeDanger: {
    backgroundColor: 'rgba(255, 113, 113, 0.14)',
    borderColor: Colors.error
  },
  badgeLatent: {
    backgroundColor: 'rgba(245, 194, 107, 0.14)',
    borderColor: Colors.warning
  },
  badgeReused: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderColor: Colors.gray[500]
  },
  textDanger: {
    color: Colors.error
  },
  textLatent: {
    color: Colors.warning
  },
  textReused: {
    color: Colors.gray[300]
  }
})

export default SSExposureBadge
