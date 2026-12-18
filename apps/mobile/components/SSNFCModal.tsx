import { Platform, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { SSIconScanNFC } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSPairedTabs from '@/components/SSPairedTabs'
import SSText from '@/components/SSText'
import { useNfcModalTransfer } from '@/hooks/useNfcModalTransfer'
import { useNfcPulseStyle } from '@/hooks/useNfcPulseStyle'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type {
  NfcModalMode,
  NfcPayloadKind,
  NfcWriteTarget
} from '@/types/models/Nfc'
import { openDeviceNfcSettings } from '@/utils/nfcHce'
import { formatByteSize, getTransferProgressPercent } from '@/utils/nfcProtocol'

type SSNFCModalProps = {
  visible: boolean
  onClose: () => void
  onContentRead: (content: string) => void
  mode: NfcModalMode
  dataToWrite?: string
  payloadKind?: NfcPayloadKind
  defaultWriteTarget?: NfcWriteTarget
}

function getDescription(mode: NfcModalMode, target: NfcWriteTarget) {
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
    activeProgress,
    activeWriteTarget,
    canChooseWriteTarget,
    handleClose,
    handlePrimaryPress,
    handleWriteTargetChange,
    hardwareSupported,
    isActive,
    nfcEnabled
  } = useNfcModalTransfer({
    dataToWrite,
    defaultWriteTarget,
    mode,
    onClose,
    onContentRead,
    payloadKind,
    visible
  })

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

  return (
    <SSModal
      visible={visible}
      fullOpacity
      label={t('common.close')}
      onClose={handleClose}
    >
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
