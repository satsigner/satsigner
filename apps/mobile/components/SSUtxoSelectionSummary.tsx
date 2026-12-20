import { StyleSheet } from 'react-native'

import { PRIVACY_MASK } from '@/constants/privacy'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import { satsToFiat } from '@/utils/fiat'
import { formatMaskedFiat, formatNumber } from '@/utils/format'

import SSAmountDisplay from './SSAmountDisplay'
import SSText from './SSText'

type SSUtxoSelectionSummaryProps = Pick<
  DisplayPreferences,
  | 'btcPrice'
  | 'currencyUnit'
  | 'fiatCurrency'
  | 'fiatEnabled'
  | 'privacyMode'
  | 'useZeroPadding'
> & {
  selectableCount: number
  selectedCount: number
  selectedSats: number
  totalSats: number
}

/** Header of the send UTXO pickers: how many are picked and what they add up to. */
function SSUtxoSelectionSummary({
  btcPrice,
  currencyUnit,
  fiatCurrency,
  fiatEnabled,
  privacyMode,
  selectableCount,
  selectedCount,
  selectedSats,
  totalSats,
  useZeroPadding
}: SSUtxoSelectionSummaryProps) {
  const zeroPadding = useZeroPadding || currencyUnit === 'btc'
  const unit = currencyUnit === 'btc' ? t('bitcoin.btc') : t('bitcoin.sats')

  function formatFiat(sats: number) {
    return formatMaskedFiat(
      satsToFiat(sats, btcPrice, fiatEnabled),
      privacyMode
    )
  }

  return (
    <SSVStack itemsCenter gap="sm">
      <SSVStack itemsCenter gap="xs">
        <SSText>
          {selectedCount} {t('common.of').toLowerCase()} {selectableCount}{' '}
          {t('common.selected').toLowerCase()}
        </SSText>
        <SSHStack gap="xs">
          <SSText size="xxs" style={styles.totalLabel}>
            {t('common.total')}
          </SSText>
          <SSText size="xxs" style={styles.totalValue}>
            {privacyMode
              ? PRIVACY_MASK
              : formatNumber(totalSats, 0, zeroPadding)}
          </SSText>
          <SSText size="xxs" style={styles.totalLabel}>
            {unit}
          </SSText>
          <SSText size="xxs" style={styles.totalValue}>
            {formatFiat(totalSats)}
          </SSText>
          <SSText size="xxs" style={styles.totalLabel}>
            {fiatCurrency}
          </SSText>
        </SSHStack>
      </SSVStack>
      <SSVStack itemsCenter gap="none">
        <SSHStack gap="xs" style={styles.baseline}>
          <SSAmountDisplay
            privacyMode={privacyMode}
            amount={selectedSats}
            decimals={0}
            useZeroPadding={useZeroPadding}
            currency={currencyUnit}
            textSize="7xl"
            weight="ultralight"
            letterSpacing={Typography.amountLetterSpacing.header}
            unitSize="xl"
          />
        </SSHStack>
        <SSHStack gap="xs" style={styles.baseline}>
          <SSText size="md" color="muted">
            {formatFiat(selectedSats)}
          </SSText>
          <SSText size="xs" style={styles.fiatCurrency}>
            {fiatCurrency}
          </SSText>
        </SSHStack>
      </SSVStack>
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  baseline: {
    alignItems: 'baseline'
  },
  fiatCurrency: {
    color: Colors.gray[500]
  },
  totalLabel: {
    color: Colors.gray[400]
  },
  totalValue: {
    color: Colors.gray[75]
  }
})

export default SSUtxoSelectionSummary
