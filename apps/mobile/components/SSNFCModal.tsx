import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { toast } from 'sonner-native'

import { SSIconScanNFC } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSPairedTabs from '@/components/SSPairedTabs'
import SSText from '@/components/SSText'
import { useNFCEmitter } from '@/hooks/useNFCEmitter'
import { useNfcPulseStyle } from '@/hooks/useNfcPulseStyle'
import { useNFCReader } from '@/hooks/useNFCReader'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type {
  NfcPayloadKind,
  NFCReadResult,
  NfcWriteTarget
} from '@/types/models/Nfc'
import { NfcCancelledError } from '@/utils/nfcError'
import { openDeviceNfcSettings } from '@/utils/nfcHce'
import { formatByteSize, getTransferProgressPercent } from '@/utils/nfcProtocol'
import { sanitizeScannedText } from '@/utils/parse'

type SSNFCModalProps = {
  visible: boolean
  onClose: () => void
  onContentRead: (content: string) => void
  mode: 'read' | 'write'
  dataToWrite?: string
  payloadKind?: NfcPayloadKind
  defaultWriteTarget?: NfcWriteTarget
}

function getSanitizedNfcText(nfcData: NFCReadResult | null) {
  if (!nfcData?.text) {
    return null
  }
  return sanitizeScannedText(nfcData.text)
}

function getDescription(mode: SSNFCModalProps['mode'], target: NfcWriteTarget) {
  if (mode === 'read') {
    return t('nfc.description.read')
  }
  return target === 'hce'
    ? t('nfc.description.writePhone')
    : t('nfc.description.writeTag')
}

function SSNFCModal({
  visible,
  onClose,
  onContentRead,
  mode,
  dataToWrite,
  payloadKind = 'text',
  defaultWriteTarget = 'hce'
}: SSNFCModalProps) {
  const {
    isEnabled: readerNfcEnabled,
    isHardwareSupported: readerHardware,
    isReading,
    progress: readProgress,
    readNFCTag,
    cancelNFCScan
  } = useNFCReader()
  const {
    isEmitting,
    emitNFCTag,
    cancelNFCScan: cancelNFCEmitterScan,
    isEnabled: emitterNfcEnabled,
    isHardwareSupported: emitterHardware,
    isHceSupported,
    progress: emitProgress
  } = useNFCEmitter()

  const autoStartedRef = useRef(false)
  const [writeTarget, setWriteTarget] = useState(defaultWriteTarget)

  const hardwareSupported = mode === 'read' ? readerHardware : emitterHardware
  const nfcEnabled = mode === 'read' ? readerNfcEnabled : emitterNfcEnabled
  const isActive = mode === 'read' ? isReading : isEmitting
  const activeProgress = mode === 'read' ? readProgress : emitProgress
  const canChooseWriteTarget = mode === 'write' && isHceSupported
  const activeWriteTarget = isHceSupported ? writeTarget : 'tag'

  async function startRead() {
    try {
      const text = getSanitizedNfcText(await readNFCTag())

      if (text === null) {
        toast.error(t('watchonly.read.nfcErrorNoData'))
        return
      }

      onContentRead(text)
      onClose()
      toast.success(t('watchonly.success.nfcRead'))
    } catch (error) {
      if (error instanceof NfcCancelledError) {
        return
      }
      const errorMessage = error instanceof Error ? error.message : undefined
      toast.error(errorMessage ?? t('nfc.error.readFailed'))
    }
  }

  async function startWrite(target: NfcWriteTarget) {
    if (!dataToWrite) {
      toast.error(t('nfc.error.noDataToWrite'))
      return
    }

    try {
      await emitNFCTag(dataToWrite, { kind: payloadKind, mode: target })
      toast.success(t('nfc.success.write'))
      onClose()
    } catch (error) {
      if (error instanceof NfcCancelledError) {
        return
      }
      const reason = error instanceof Error ? error.message : 'unknown'
      toast.error(`${t('nfc.error.writeFailed')}: ${reason}`)
    }
  }

  async function handleClose() {
    await (mode === 'read' ? cancelNFCScan() : cancelNFCEmitterScan())
    onClose()
  }

  function handleWriteTargetChange(target: NfcWriteTarget) {
    if (target === writeTarget) {
      return
    }
    setWriteTarget(target)
    if (!hardwareSupported || !nfcEnabled) {
      return
    }
    void cancelNFCEmitterScan()
    void startWrite(target)
  }

  const triggerAutoStart = useEffectEvent(() => {
    if (mode === 'read') {
      void startRead()
    } else {
      void startWrite(activeWriteTarget)
    }
  })

  useEffect(() => {
    if (!visible) {
      autoStartedRef.current = false
      return
    }
    if (autoStartedRef.current || !hardwareSupported || !nfcEnabled) {
      return
    }
    if (mode === 'write' && !dataToWrite) {
      return
    }
    autoStartedRef.current = true
    triggerAutoStart()
  }, [visible, hardwareSupported, nfcEnabled, mode, dataToWrite])

  const pulseCircleStyle = useNfcPulseStyle(visible && isActive)

  const title = mode === 'read' ? t('nfc.mode.read') : t('nfc.mode.write')
  const description = getDescription(mode, activeWriteTarget)
  const statusLabel = isActive
    ? mode === 'read'
      ? t('watchonly.read.scanning')
      : t('nfc.button.writing')
    : title

  const percent = getTransferProgressPercent(activeProgress)
  const showProgress =
    isActive && activeProgress !== null && activeProgress.bytesTransferred > 0

  function handlePrimaryPress() {
    if (isActive) {
      void handleClose()
      return
    }
    if (mode === 'read') {
      void startRead()
    } else {
      void startWrite(activeWriteTarget)
    }
  }

  return (
    <SSModal visible={visible} fullOpacity onClose={handleClose}>
      <SSVStack itemsCenter gap="lg" style={styles.content}>
        <SSVStack itemsCenter gap="xs">
          <SSText uppercase weight="medium" size="md">
            {title}
          </SSText>
          <SSText center color="muted" size="sm" style={styles.descriptionText}>
            {description}
          </SSText>
        </SSVStack>

        {canChooseWriteTarget ? (
          <SSVStack widthFull>
            <SSPairedTabs<NfcWriteTarget>
              activeTab={activeWriteTarget}
              primary={{ key: 'hce', label: t('nfc.target.phone') }}
              secondary={{ key: 'tag', label: t('nfc.target.tag') }}
              onChange={handleWriteTargetChange}
            />
          </SSVStack>
        ) : null}

        <Animated.View style={pulseCircleStyle}>
          <SSVStack itemsCenter gap="sm">
            <SSIconScanNFC height={34} width={30} />
            <SSText
              uppercase
              size="xs"
              color={isActive ? 'white' : 'muted'}
              weight="medium"
            >
              {statusLabel}
            </SSText>
          </SSVStack>
        </Animated.View>

        {showProgress && activeProgress ? (
          <SSVStack itemsCenter gap="xs" style={styles.progressContainer}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${percent}%` }]} />
            </View>
            <SSText color="muted" size="xs" type="mono">
              {`${percent}% · ${formatByteSize(activeProgress.bytesTransferred)} / ${formatByteSize(activeProgress.totalBytes)}`}
            </SSText>
          </SSVStack>
        ) : null}

        {!hardwareSupported ? (
          <SSText center color="muted" size="sm">
            {t('watchonly.read.nfcNotAvailable')}
          </SSText>
        ) : null}

        {hardwareSupported && !nfcEnabled ? (
          <SSVStack itemsCenter gap="sm" widthFull>
            <SSText center color="muted" size="sm">
              {t('watchonly.read.nfcTurnOnInSettings')}
            </SSText>
            {Platform.OS === 'android' ? (
              <SSButton
                label={t('settings.developer.nfc.openNfcSettings')}
                variant="secondary"
                onPress={() => void openDeviceNfcSettings()}
              />
            ) : null}
          </SSVStack>
        ) : null}

        <SSVStack widthFull>
          <SSButton
            label={
              isActive
                ? t('common.cancel')
                : mode === 'read'
                  ? t('nfc.button.startReading')
                  : t('nfc.button.startWriting')
            }
            variant={isActive ? 'outline' : 'secondary'}
            disabled={!hardwareSupported || !nfcEnabled}
            onPress={handlePrimaryPress}
          />
        </SSVStack>
      </SSVStack>
    </SSModal>
  )
}

const styles = StyleSheet.create({
  content: {
    alignSelf: 'stretch',
    paddingVertical: 12,
    width: '100%'
  },
  descriptionText: {
    maxWidth: 280
  },
  progressContainer: {
    maxWidth: 260,
    width: '100%'
  },
  progressFill: {
    backgroundColor: Colors.white,
    borderRadius: 2,
    height: '100%'
  },
  progressTrack: {
    backgroundColor: Colors.gray[800],
    borderRadius: 2,
    height: 4,
    overflow: 'hidden',
    width: '100%'
  }
})

export default SSNFCModal
