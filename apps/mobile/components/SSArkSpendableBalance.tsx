import { StyleSheet } from 'react-native'

import SSText from '@/components/SSText'
import { PRIVACY_MASK } from '@/constants/privacy'
import { t } from '@/locales'
import { Colors } from '@/styles'
import { formatNumber } from '@/utils/format'

type SSArkSpendableBalanceProps = {
  isError: boolean
  onRetry: () => void
  privacyMode: boolean
  spendableSats: number | undefined
}

function SSArkSpendableBalance({
  isError,
  onRetry,
  privacyMode,
  spendableSats
}: SSArkSpendableBalanceProps) {
  if (spendableSats !== undefined) {
    return (
      <SSText color="muted" size="xs">
        {t('ark.send.spendable', {
          amount: privacyMode ? PRIVACY_MASK : formatNumber(spendableSats)
        })}
      </SSText>
    )
  }
  if (isError) {
    return (
      <SSText size="xs" style={styles.error} onPress={onRetry}>
        {t('ark.send.error.loadBalance')}
      </SSText>
    )
  }
  return (
    <SSText color="muted" size="xs">
      {t('common.loading')}
    </SSText>
  )
}

const styles = StyleSheet.create({
  error: {
    color: Colors.warning
  }
})

export default SSArkSpendableBalance
