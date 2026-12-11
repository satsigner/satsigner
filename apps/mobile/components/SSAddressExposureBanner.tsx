import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSText from '@/components/SSText'
import { PRIVACY_MASK } from '@/constants/privacy'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { Account } from '@/types/models/Account'
import type {
  AccountExposureSummary,
  AddressExposureFilter
} from '@/utils/addressExposure'
import {
  getDistinctSweepLabels,
  getExposedUtxos
} from '@/utils/addressExposure'
import { startExposureSweep } from '@/utils/exposureSweep'
import { formatNumber } from '@/utils/format'

type SSAddressExposureBannerProps = {
  account: Account
  summary: AccountExposureSummary
  filter: AddressExposureFilter
  onFilterChange: (filter: AddressExposureFilter) => void
  privacyMode: boolean
}

const EXPOSURE_FILTERS: AddressExposureFilter[] = ['all', 'exposed', 'reused']

function getFilterLabel(filter: AddressExposureFilter): string {
  if (filter === 'exposed') {
    return t('address.exposure.filter.exposed')
  }
  if (filter === 'reused') {
    return t('address.exposure.filter.reused')
  }
  return t('address.exposure.filter.all')
}

function SSAddressExposureBanner({
  account,
  summary,
  filter,
  onFilterChange,
  privacyMode
}: SSAddressExposureBannerProps) {
  const [confirmSweepVisible, setConfirmSweepVisible] = useState(false)

  const hasIssues =
    summary.dangerAddresses.length > 0 ||
    summary.latentAddresses.length > 0 ||
    summary.reusedAddresses.length > 0

  if (!hasIssues) {
    return null
  }

  const dangerCount = summary.dangerAddresses.length
  const latentCount = summary.latentAddresses.length
  const dangerUtxos = getExposedUtxos(account, summary, false)
  const canSweep = account.policyType !== 'watchonly' && dangerUtxos.length > 0
  const distinctLabels = getDistinctSweepLabels(dangerUtxos)

  function handleSweepPress() {
    if (distinctLabels.length > 1) {
      setConfirmSweepVisible(true)
      return
    }
    startExposureSweep({
      account,
      label: t('address.exposure.sweepLabel'),
      utxos: dangerUtxos
    })
  }

  function handleConfirmConsolidateSweep() {
    setConfirmSweepVisible(false)
    startExposureSweep({
      account,
      label: t('address.exposure.sweepLabel'),
      utxos: dangerUtxos
    })
  }

  return (
    <SSVStack gap="xs" style={styles.container}>
      {(dangerCount > 0 || latentCount > 0) && (
        <View
          style={[
            styles.summaryBox,
            dangerCount > 0 ? styles.summaryDanger : styles.summaryLatent
          ]}
        >
          <SSVStack gap="xs">
            <SSHStack justifyBetween style={styles.summaryRow}>
              <SSVStack gap="none" style={styles.summaryTextWrap}>
                <SSText
                  size="xs"
                  weight="medium"
                  style={
                    dangerCount > 0 ? styles.dangerText : styles.latentText
                  }
                >
                  {dangerCount > 0
                    ? t('address.exposure.banner.dangerTitle', {
                        count: dangerCount
                      })
                    : t('address.exposure.banner.latentTitle', {
                        count: latentCount
                      })}
                </SSText>
                <SSText size="xs" color="muted">
                  {dangerCount > 0
                    ? t('address.exposure.banner.dangerAmount', {
                        amount: privacyMode
                          ? PRIVACY_MASK
                          : `${formatNumber(summary.dangerSats)} ${t('bitcoin.sats')}`
                      })
                    : t('address.exposure.banner.latentAmount', {
                        amount: privacyMode
                          ? PRIVACY_MASK
                          : `${formatNumber(summary.latentSats)} ${t('bitcoin.sats')}`
                      })}
                </SSText>
              </SSVStack>
              {canSweep ? (
                <SSButton
                  label={t('address.exposure.sweepButton')}
                  variant="outline"
                  style={styles.sweepButton}
                  textStyle={styles.sweepButtonText}
                  onPress={handleSweepPress}
                />
              ) : null}
            </SSHStack>
          </SSVStack>
        </View>
      )}
      <SSHStack gap="xs">
        {EXPOSURE_FILTERS.map((option) => (
          <SSButton
            key={option}
            uppercase
            label={getFilterLabel(option)}
            variant={filter === option ? 'secondary' : 'outline'}
            style={styles.filterButton}
            textStyle={styles.filterButtonText}
            onPress={() => onFilterChange(option)}
          />
        ))}
      </SSHStack>
      <SSModal
        visible={confirmSweepVisible}
        onClose={() => setConfirmSweepVisible(false)}
      >
        <SSVStack gap="md">
          <SSText size="lg" weight="bold" uppercase>
            {t('address.exposure.privacyWarningTitle')}
          </SSText>
          <SSText size="sm" color="muted">
            {t('address.exposure.privacyWarningBody', {
              count: distinctLabels.length,
              labels: distinctLabels.join(', ')
            })}
          </SSText>
          <SSVStack gap="xs">
            <SSButton
              label={t('address.exposure.privacyWarningConfirm')}
              variant="secondary"
              onPress={handleConfirmConsolidateSweep}
            />
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={() => setConfirmSweepVisible(false)}
            />
          </SSVStack>
        </SSVStack>
      </SSModal>
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  container: {
    marginTop: 8
  },
  dangerText: {
    color: Colors.error
  },
  filterButton: {
    flex: 1,
    height: 32,
    paddingHorizontal: 8
  },
  filterButtonText: {
    fontSize: 11
  },
  latentText: {
    color: Colors.warning
  },
  summaryBox: {
    borderRadius: 6,
    borderWidth: 1,
    padding: 10
  },
  summaryDanger: {
    backgroundColor: 'rgba(255, 113, 113, 0.08)',
    borderColor: 'rgba(255, 113, 113, 0.4)'
  },
  summaryLatent: {
    backgroundColor: 'rgba(245, 194, 107, 0.08)',
    borderColor: 'rgba(245, 194, 107, 0.4)'
  },
  summaryRow: {
    alignItems: 'center',
    gap: 8
  },
  summaryTextWrap: {
    flex: 1
  },
  sweepButton: {
    height: 34,
    paddingHorizontal: 10,
    width: undefined
  },
  sweepButtonText: {
    fontSize: 11
  }
})

export default SSAddressExposureBanner
