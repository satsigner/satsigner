import { StyleSheet, View } from 'react-native'

import SSIconChevronRight from '@/components/icons/SSIconChevronRight'
import SSNotice from '@/components/SSNotice'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import { PRIVACY_MASK } from '@/constants/privacy'
import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import {
  formatArkBoardConfirmationsTime,
  formatPendingBoardMessage
} from '@/utils/arkBoard'
import { formatNumber } from '@/utils/format'

type SSArkBoardingBannerProps = {
  amountSats: number
  privacyMode: boolean
  requiredConfirmations?: number
  onPress?: () => void
}

export default function SSArkBoardingBanner({
  amountSats,
  privacyMode,
  requiredConfirmations,
  onPress
}: SSArkBoardingBannerProps) {
  const time = formatArkBoardConfirmationsTime(requiredConfirmations)
  const content = (
    <SSNotice
      variant="pending"
      message={formatPendingBoardMessage(time)}
      header={
        <SSHStack gap="xs" justifyBetween style={styles.header}>
          <SSText size="xs" weight="medium" uppercase>
            {t('ark.board.boardingBannerTitle')}
          </SSText>
          <SSText size="sm" weight="medium">
            {privacyMode ? PRIVACY_MASK : formatNumber(amountSats)}{' '}
            <SSText color="muted" size="xxs">
              {t('bitcoin.sats')}
            </SSText>
          </SSText>
        </SSHStack>
      }
      trailing={onPress && <SSIconChevronRight width={6} height={12} />}
    />
  )
  if (!onPress) {
    return <View style={styles.container}>{content}</View>
  }
  return (
    <SSPressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.container}
    >
      {content}
    </SSPressable>
  )
}

const styles = StyleSheet.create({
  container: { alignSelf: 'stretch', marginTop: 10 },
  header: { flexWrap: 'wrap' }
})
