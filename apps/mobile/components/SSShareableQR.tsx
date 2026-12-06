import { useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import { View } from 'react-native'
import type { StyleProp, ViewStyle, ViewInstance } from 'react-native'

import SSQRCode from './SSQRCode'
import type { QRErrorCorrectionLevel } from './SSQRCode'
import SSShareButton from './SSShareButton'

type SSShareableQRProps = {
  value: string
  size?: number
  ecl?: QRErrorCorrectionLevel
  color?: string
  backgroundColor?: string
  containerStyle?: StyleProp<ViewStyle>
  qrRef?: RefObject<ViewInstance | null>
  hideShareButton?: boolean
  children?: ReactNode
}

function SSShareableQR({
  value,
  size,
  ecl,
  color,
  backgroundColor,
  containerStyle,
  qrRef: externalRef,
  hideShareButton = false,
  children
}: SSShareableQRProps) {
  const internalRef = useRef<ViewInstance>(null)
  const qrRef = externalRef ?? internalRef

  return (
    <>
      <View collapsable={false} ref={qrRef} style={containerStyle}>
        <SSQRCode
          value={value}
          size={size}
          ecl={ecl}
          color={color}
          backgroundColor={backgroundColor}
        />
      </View>
      {children}
      {!hideShareButton && <SSShareButton qrRef={qrRef} />}
    </>
  )
}

export default SSShareableQR
