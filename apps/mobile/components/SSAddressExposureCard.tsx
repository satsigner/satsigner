import { StyleSheet, View } from 'react-native'

import SSButton from '@/components/SSButton'
import SSExposureBadge from '@/components/SSExposureBadge'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { AddressExposureAnalysis } from '@/utils/addressExposure'

type SSAddressExposureCardProps = {
  analysis: AddressExposureAnalysis
  onSweep?: () => void
  sweepLabel?: string
  showClean?: boolean
}

function getHeadline(analysis: AddressExposureAnalysis): string {
  if (analysis.risk === 'danger') {
    return analysis.revealedBy === 'output'
      ? t('address.exposure.headline.dangerOutput')
      : t('address.exposure.headline.dangerSpend')
  }
  if (analysis.risk === 'latent') {
    return t('address.exposure.headline.latent')
  }
  if (analysis.risk === 'reused') {
    return t('address.exposure.headline.reused')
  }
  return analysis.balance > 0
    ? t('address.exposure.headline.cleanFunded')
    : t('address.exposure.headline.cleanEmpty')
}

function getDetail(analysis: AddressExposureAnalysis): string {
  if (analysis.risk === 'danger') {
    return analysis.revealedBy === 'output'
      ? t('address.exposure.detail.dangerOutput')
      : t('address.exposure.detail.dangerSpend')
  }
  if (analysis.risk === 'latent') {
    return t('address.exposure.detail.latent', {
      count: analysis.utxoCount
    })
  }
  if (analysis.risk === 'reused') {
    return t('address.exposure.detail.reused')
  }
  return analysis.balance > 0
    ? t('address.exposure.detail.cleanFunded')
    : t('address.exposure.detail.cleanEmpty')
}

function SSAddressExposureCard({
  analysis,
  onSweep,
  sweepLabel,
  showClean = false
}: SSAddressExposureCardProps) {
  if (analysis.risk === 'clean' && !showClean) {
    return null
  }

  const borderStyle =
    analysis.risk === 'danger'
      ? styles.cardDanger
      : analysis.risk === 'latent'
        ? styles.cardLatent
        : styles.cardNeutral

  return (
    <View style={[styles.card, borderStyle]}>
      <SSVStack gap="xs">
        <SSHStack justifyBetween style={styles.headerRow}>
          <SSText weight="medium" size="sm" style={styles.headline}>
            {getHeadline(analysis)}
          </SSText>
          <SSExposureBadge risk={analysis.risk} compact />
        </SSHStack>
        <SSText size="xs" color="muted">
          {getDetail(analysis)}
        </SSText>
        {onSweep && sweepLabel ? (
          <SSButton
            label={sweepLabel}
            variant="outline"
            style={styles.actionButton}
            onPress={onSweep}
          />
        ) : null}
      </SSVStack>
    </View>
  )
}

const styles = StyleSheet.create({
  actionButton: {
    marginTop: 6
  },
  card: {
    borderRadius: 6,
    borderWidth: 1,
    padding: 12
  },
  cardDanger: {
    backgroundColor: 'rgba(255, 113, 113, 0.08)',
    borderColor: 'rgba(255, 113, 113, 0.45)'
  },
  cardLatent: {
    backgroundColor: 'rgba(245, 194, 107, 0.08)',
    borderColor: 'rgba(245, 194, 107, 0.45)'
  },
  cardNeutral: {
    backgroundColor: Colors.gray[950],
    borderColor: Colors.gray[800]
  },
  headerRow: {
    alignItems: 'center',
    gap: 8
  },
  headline: {
    flex: 1
  }
})

export default SSAddressExposureCard
