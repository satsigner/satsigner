import { StyleSheet, View } from 'react-native'

import { SSIconChevronRight } from '@/components/icons'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import { PRIVACY_MASK } from '@/constants/privacy'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Sizes } from '@/styles'
import { formatArkBoardConfirmationsTime } from '@/utils/arkBoard'
import { formatNumber } from '@/utils/format'

const CHEVRON_SIZE = 10
const BOARDING_BG = 'rgba(220, 187, 19, 0.10)'
const BOARDING_BORDER = 'rgba(220, 187, 19, 0.35)'

type SSArkBoardingBannerProps = {
  amountSats: number
  privacyMode: boolean
  requiredConfirmations?: number
  onPress?: () => void
}

function SSArkBoardingBanner({
  amountSats,
  privacyMode,
  requiredConfirmations,
  onPress
}: SSArkBoardingBannerProps) {
  if (amountSats <= 0) {
    return null
  }
  const timeLabel = formatArkBoardConfirmationsTime(requiredConfirmations)
  const note = timeLabel
    ? t('ark.board.boardingBannerNoteWithTime', { time: timeLabel })
    : t('ark.board.boardingBannerNote')

  const content = (
    <SSVStack gap="xxs" style={styles.container}>
      <SSHStack justifyBetween style={styles.header}>
        <SSHStack gap="xs" style={styles.titleRow}>
          <View style={styles.dot} />
          <SSText size="xs" uppercase style={styles.title}>
            {t('ark.board.boardingBannerTitle')}
          </SSText>
        </SSHStack>
        <SSHStack gap="xs" style={styles.amountRow}>
          <SSHStack gap="xxs" style={styles.amount}>
            <SSText size="sm" weight="medium" style={styles.amountValue}>
              {privacyMode ? PRIVACY_MASK : formatNumber(amountSats)}
            </SSText>
            <SSText size="xxs" style={styles.amountUnit}>
              {t('bitcoin.sats')}
            </SSText>
          </SSHStack>
          {onPress && (
            <SSIconChevronRight
              height={CHEVRON_SIZE}
              width={CHEVRON_SIZE}
              stroke={Colors.warning}
            />
          )}
        </SSHStack>
      </SSHStack>
      <SSText color="muted" size="xs">
        {note}
      </SSText>
    </SSVStack>
  )

  if (!onPress) {
    return content
  }

  return (
    <SSPressable onPress={onPress} style={styles.pressable}>
      {content}
    </SSPressable>
  )
}

const styles = StyleSheet.create({
  amount: {
    alignItems: 'baseline'
  },
  amountRow: {
    alignItems: 'center'
  },
  amountUnit: {
    color: Colors.warning
  },
  amountValue: {
    color: Colors.warning
  },
  container: {
    alignSelf: 'stretch',
    backgroundColor: BOARDING_BG,
    borderColor: BOARDING_BORDER,
    borderRadius: Sizes.panel.borderRadius,
    borderWidth: Sizes.panel.borderWidth,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  dot: {
    backgroundColor: Colors.warning,
    borderRadius: 3,
    height: 6,
    width: 6
  },
  header: {
    alignItems: 'center'
  },
  pressable: {
    alignSelf: 'stretch'
  },
  title: {
    color: Colors.warning,
    letterSpacing: 0.6
  },
  titleRow: {
    alignItems: 'center'
  }
})

export default SSArkBoardingBanner
