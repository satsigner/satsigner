import type { RefObject } from 'react'
import { StyleSheet, View } from 'react-native'
import type { ViewInstance } from 'react-native'

import SSQRCode from '@/components/SSQRCode'
import type { QRErrorCorrectionLevel } from '@/components/SSQRCode'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import { formatNumber } from '@/utils/format'
import type { ReceiveShareDetails } from '@/utils/receiveShare'

const CARD_WIDTH = 360
const CARD_PADDING = 32
const QR_SIZE = CARD_WIDTH - CARD_PADDING * 2
const OFFSCREEN_OFFSET = -10_000

type SSReceiveShareCardProps = {
  details: ReceiveShareDetails
  ecl: QRErrorCorrectionLevel
  viewRef: RefObject<ViewInstance | null>
}

type DetailRowProps = {
  title: string
  value: string
}

function DetailRow({ title, value }: DetailRowProps) {
  return (
    <SSHStack justifyBetween gap="sm">
      <SSText size="sm" uppercase style={styles.detailTitle}>
        {title}
      </SSText>
      <SSText size="sm" color="black" style={styles.detailValue}>
        {value}
      </SSText>
    </SSHStack>
  )
}

/**
 * Off-screen card captured as the shared receive image. Dark modules on white
 * with a quiet zone scan reliably in other wallets, unlike the on-screen
 * light-on-dark QR.
 */
function SSReceiveShareCard({
  details,
  ecl,
  viewRef
}: SSReceiveShareCardProps) {
  return (
    <View
      style={styles.offscreen}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View collapsable={false} ref={viewRef} style={styles.card}>
        <SSQRCode
          value={details.uri}
          size={QR_SIZE}
          ecl={ecl}
          color={Colors.black}
          backgroundColor={Colors.white}
        />
        <SSVStack gap="xs" style={styles.details}>
          {details.label ? (
            <DetailRow title={t('receive.label')} value={details.label} />
          ) : null}
          {details.amountSats !== undefined ? (
            <DetailRow
              title={t('receive.share.amount')}
              value={`${formatNumber(details.amountSats)} ${t('bitcoin.sats')}`}
            />
          ) : null}
          {details.payjoin ? (
            <DetailRow
              title={t('receive.payjoin.enable')}
              value={t('receive.share.payjoinEnabled')}
            />
          ) : null}
        </SSVStack>
        <SSText size="xs" color="black" style={styles.uri}>
          {details.uri}
        </SSText>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.white,
    gap: 16,
    padding: CARD_PADDING,
    width: CARD_WIDTH
  },
  detailTitle: {
    color: Colors.gray[400]
  },
  detailValue: {
    flexShrink: 1,
    textAlign: 'right'
  },
  details: {
    width: '100%'
  },
  offscreen: {
    left: OFFSCREEN_OFFSET,
    position: 'absolute',
    top: 0
  },
  uri: {
    fontFamily: Typography.geistMonoRegular
  }
})

export default SSReceiveShareCard
