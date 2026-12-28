import { useRef } from 'react'
import type { ReactNode } from 'react'
import { StyleSheet, useWindowDimensions } from 'react-native'
import type { ViewInstance } from 'react-native'

import SSPairedTabs from '@/components/SSPairedTabs'
import SSShareableQR from '@/components/SSShareableQR'
import SSShareButton from '@/components/SSShareButton'
import SSText from '@/components/SSText'
import { useEcashTokenQr } from '@/hooks/useEcashTokenQr'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'

const QR_WIDTH_RATIO = 0.88

type SSEcashTokenQRProps = {
  token: string
  /** Shown between the QR code and its share button. */
  children?: ReactNode
}

function SSEcashTokenQR({ token, children }: SSEcashTokenQRProps) {
  const { width } = useWindowDimensions()
  const qrRef = useRef<ViewInstance>(null)
  const {
    canAnimate,
    ecl,
    frameNumber,
    isAnimated,
    isLong,
    mode,
    setSelectedMode,
    totalFrames,
    value
  } = useEcashTokenQr(token)

  return (
    <>
      <SSVStack gap="xs" itemsCenter>
        {ecl ? (
          <SSShareableQR
            qrRef={qrRef}
            value={value}
            size={Math.floor(width * QR_WIDTH_RATIO)}
            ecl={ecl}
            hideShareButton
          />
        ) : (
          <SSText center color="muted">
            {t('ecash.send.qrStaticTooLong')}
          </SSText>
        )}
        <SSText color="muted" size="xs" style={styles.frameCounter}>
          {isAnimated ? `${frameNumber} / ${totalFrames}` : ''}
        </SSText>
        {isAnimated && isLong && (
          <SSText center color="muted" size="xs">
            {t('ecash.send.qrAnimatedReason')}
          </SSText>
        )}
        {canAnimate && (
          <SSPairedTabs
            activeTab={mode}
            onChange={setSelectedMode}
            primary={{ key: 'static', label: t('ecash.send.staticQR') }}
            secondary={{ key: 'animated', label: t('ecash.send.animatedQR') }}
          />
        )}
      </SSVStack>
      {children}
      {!isAnimated && ecl && <SSShareButton qrRef={qrRef} />}
    </>
  )
}

const styles = StyleSheet.create({
  frameCounter: {
    height: 16
  }
})

export default SSEcashTokenQR
