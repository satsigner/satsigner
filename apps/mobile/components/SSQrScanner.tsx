import { CameraView } from 'expo-camera'
import type {
  AvailableLenses,
  BarcodeScanningResult,
  BarcodeSettings
} from 'expo-camera'
import { Platform } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import { SsQrScannerView } from '@/modules/ss-qr-scanner'
import type {
  CodeScannedEvent,
  ScannerMetricsEvent
} from '@/modules/ss-qr-scanner'
import { scannedPayload } from '@/utils/qrScan'

const QR_ONLY: BarcodeSettings = { barcodeTypes: ['qr'] }

export type QrScannerMetrics = ScannerMetricsEvent['nativeEvent']

type SSQrScannerProps = {
  /** Called with each decoded payload. Leave undefined to pause scanning. */
  onScan?: (payload: string) => void
  onAvailableLensesChanged?: (event: AvailableLenses) => void
  onMetrics?: (metrics: QrScannerMetrics) => void
  selectedLens?: string
  style?: StyleProp<ViewStyle>
  torch?: boolean
  zoom?: number
}

/**
 * Camera view that decodes QR codes. Android uses the zxing-cpp scanner in
 * modules/ss-qr-scanner, so the APK carries no Google ML Kit; iOS keeps
 * expo-camera, which decodes with AVFoundation.
 */
export default function SSQrScanner({
  onScan,
  onAvailableLensesChanged,
  onMetrics,
  selectedLens,
  style,
  torch = false,
  zoom = 0
}: SSQrScannerProps) {
  function handleCode(
    code: BarcodeScanningResult | CodeScannedEvent['nativeEvent']
  ) {
    const payload = scannedPayload(code)
    if (payload) {
      onScan?.(payload)
    }
  }

  function handleCodeScanned(event: CodeScannedEvent) {
    handleCode(event.nativeEvent)
  }

  function handleMetrics(event: ScannerMetricsEvent) {
    onMetrics?.(event.nativeEvent)
  }

  if (Platform.OS === 'android') {
    return (
      <SsQrScannerView
        onCodeScanned={handleCodeScanned}
        onMetrics={onMetrics ? handleMetrics : undefined}
        reportMetrics={onMetrics !== undefined}
        scanning={onScan !== undefined}
        style={style}
        torch={torch}
        zoom={zoom}
      />
    )
  }

  return (
    <CameraView
      barcodeScannerSettings={QR_ONLY}
      enableTorch={torch}
      onAvailableLensesChanged={onAvailableLensesChanged}
      onBarcodeScanned={onScan ? handleCode : undefined}
      selectedLens={selectedLens}
      style={style}
      zoom={zoom}
    />
  )
}
