import * as Clipboard from 'expo-clipboard'
import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View
} from 'react-native'
import Animated from 'react-native-reanimated'
import { toast } from 'sonner-native'

import { SSIconScanNFC } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSSeparator from '@/components/SSSeparator'
import SSText from '@/components/SSText'
import { useNfcPulseStyle } from '@/hooks/useNfcPulseStyle'
import { useNFCReader } from '@/hooks/useNFCReader'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import type { NFCReadResult, NfcTransferProgress } from '@/types/models/Nfc'
import { NfcCancelledError } from '@/utils/nfcError'
import { openDeviceNfcSettings } from '@/utils/nfcHce'
import { formatByteSize } from '@/utils/nfcProtocol'

type InspectorViewMode = 'text' | 'hex'

type InspectedPayload = {
  hex: string
  scannedAt: string
  stats: NFCReadResult['stats']
  text: string
}

function bytesToHexString(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex')
}

function extractInspectedPayload(result: NFCReadResult): InspectedPayload {
  const text = result.text ?? result.textRecordSignedTxHex ?? ''
  const rawBytes =
    result.rawBytes ??
    result.txnRecordPayload ??
    new Uint8Array(Buffer.from(text, 'utf8'))

  return {
    hex: bytesToHexString(rawBytes),
    scannedAt: new Date().toLocaleTimeString(),
    stats: result.stats,
    text
  }
}

function getProgressPercent(progress: NfcTransferProgress | null): number {
  if (!progress || progress.totalBytes <= 0) {
    return 0
  }
  return Math.min(
    100,
    Math.round((progress.bytesTransferred / progress.totalBytes) * 100)
  )
}

export default function DeveloperNfcInspector() {
  const router = useRouter()
  const reader = useNFCReader()

  const [inspected, setInspected] = useState<InspectedPayload | null>(null)
  const [viewMode, setViewMode] = useState<InspectorViewMode>('text')
  const [scanCount, setScanCount] = useState(0)

  const pulseStyle = useNfcPulseStyle(reader.isReading)
  const percent = getProgressPercent(reader.progress)

  async function handleToggleScan() {
    if (reader.isReading) {
      await reader.cancelNFCScan()
      return
    }

    try {
      const result = await reader.readNFCTag()
      if (!result) {
        toast.error(t('watchonly.read.nfcErrorNoData'))
        return
      }
      setInspected(extractInspectedPayload(result))
      setScanCount((prev) => prev + 1)
      toast.success(t('settings.developer.nfc.receiveSuccess'))
    } catch (error) {
      if (error instanceof NfcCancelledError) {
        return
      }
      const message = error instanceof Error ? error.message : String(error)
      toast.error(message)
    }
  }

  async function handleCopy() {
    if (!inspected) {
      return
    }
    const content = viewMode === 'hex' ? inspected.hex : inspected.text
    await Clipboard.setStringAsync(content)
    toast.success(t('common.copiedToClipboard'))
  }

  function handleClear() {
    setInspected(null)
  }

  const displayedContent = inspected
    ? viewMode === 'hex'
      ? inspected.hex
      : inspected.text
    : ''

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => (
            <SSText uppercase>
              {t('settings.developer.nfcInspector.title')}
            </SSText>
          )
        }}
      />
      <SSMainLayout>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <SSVStack gap="lg" style={styles.container}>
            <SSText color="muted" size="sm">
              {t('settings.developer.nfcInspector.description')}
            </SSText>

            <SSVStack itemsCenter gap="md">
              <Pressable
                accessibilityRole="button"
                disabled={!reader.isHardwareSupported || !reader.isEnabled}
                onPress={handleToggleScan}
              >
                <Animated.View style={pulseStyle}>
                  <SSVStack itemsCenter gap="sm">
                    <SSIconScanNFC height={34} width={30} />
                    <SSText
                      uppercase
                      size="xs"
                      color={reader.isReading ? 'white' : 'muted'}
                      weight="medium"
                    >
                      {reader.isReading
                        ? t('watchonly.read.scanning')
                        : t('settings.developer.nfcInspector.tapToScan')}
                    </SSText>
                  </SSVStack>
                </Animated.View>
              </Pressable>

              {reader.isReading &&
              reader.progress &&
              reader.progress.bytesTransferred > 0 ? (
                <SSVStack itemsCenter gap="xs" style={styles.progressContainer}>
                  <View style={styles.progressTrack}>
                    <View
                      style={[styles.progressFill, { width: `${percent}%` }]}
                    />
                  </View>
                  <SSText color="muted" size="xs" type="mono">
                    {`${percent}% · ${formatByteSize(reader.progress.bytesTransferred)} / ${formatByteSize(reader.progress.totalBytes)}`}
                  </SSText>
                </SSVStack>
              ) : null}

              {!reader.isHardwareSupported ? (
                <SSText center color="muted" size="sm">
                  {t('watchonly.read.nfcNotAvailable')}
                </SSText>
              ) : null}

              {reader.isHardwareSupported && !reader.isEnabled ? (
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
                    reader.isReading
                      ? t('common.cancel')
                      : t('settings.developer.nfcInspector.scanButton')
                  }
                  variant={reader.isReading ? 'outline' : 'secondary'}
                  disabled={!reader.isHardwareSupported || !reader.isEnabled}
                  onPress={handleToggleScan}
                />
              </SSVStack>
            </SSVStack>

            <SSSeparator color="gradient" />

            {inspected ? (
              <SSVStack gap="md">
                <SSHStack justifyBetween>
                  <SSText uppercase size="xs" color="muted">
                    {`${t('settings.developer.nfcInspector.payloadLabel')} #${scanCount} · ${inspected.scannedAt}`}
                  </SSText>
                  <SSText size="xs" type="mono" color="muted">
                    {formatByteSize(
                      inspected.stats?.rawByteLength ??
                        Buffer.byteLength(inspected.text, 'utf8')
                    )}
                  </SSText>
                </SSHStack>

                {inspected.stats ? (
                  <SSVStack gap="xxs" style={styles.metaCard}>
                    <SSText size="xs" type="mono" color="muted">
                      {`Protocol: ${inspected.stats.protocol} · Kind: ${inspected.stats.kind} · ${inspected.stats.elapsedMs}ms`}
                    </SSText>
                    {inspected.stats.sha256Hex ? (
                      <SSText size="xs" type="mono" color="muted">
                        {`SHA-256: ${inspected.stats.sha256Hex.slice(0, 24)}… (${inspected.stats.integrityVerified ? 'verified' : 'unverified'})`}
                      </SSText>
                    ) : null}
                  </SSVStack>
                ) : null}

                <SSHStack gap="xs">
                  <View style={styles.flexOne}>
                    <SSButton
                      label={t('settings.developer.nfcInspector.viewText')}
                      variant={viewMode === 'text' ? 'secondary' : 'outline'}
                      onPress={() => setViewMode('text')}
                    />
                  </View>
                  <View style={styles.flexOne}>
                    <SSButton
                      label={t('settings.developer.nfcInspector.viewHex')}
                      variant={viewMode === 'hex' ? 'secondary' : 'outline'}
                      onPress={() => setViewMode('hex')}
                    />
                  </View>
                </SSHStack>

                <TextInput
                  editable={false}
                  multiline
                  scrollEnabled={false}
                  selectTextOnFocus
                  showSoftInputOnFocus={false}
                  style={styles.inspectorBox}
                  value={displayedContent}
                />

                <SSHStack gap="sm">
                  <View style={styles.flexOne}>
                    <SSButton
                      label={t('common.copy')}
                      variant="secondary"
                      onPress={handleCopy}
                    />
                  </View>
                  <View style={styles.flexOne}>
                    <SSButton
                      label={t('common.clear')}
                      variant="outline"
                      onPress={handleClear}
                    />
                  </View>
                </SSHStack>
              </SSVStack>
            ) : (
              <SSText center color="muted" size="sm">
                {t('settings.developer.nfcInspector.empty')}
              </SSText>
            )}

            <SSButton
              label={t('common.back')}
              variant="ghost"
              onPress={() => router.back()}
            />
          </SSVStack>
        </ScrollView>
      </SSMainLayout>
    </>
  )
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: 32
  },
  flexOne: {
    flex: 1
  },
  inspectorBox: {
    backgroundColor: Colors.gray[950],
    borderColor: Colors.gray[800],
    borderRadius: 4,
    borderWidth: 1,
    color: Colors.gray[100],
    fontFamily: Typography.geistMonoRegular,
    fontSize: 12,
    minHeight: 140,
    padding: 12,
    textAlignVertical: 'top'
  },
  metaCard: {
    backgroundColor: Colors.gray[950],
    borderColor: Colors.gray[850],
    borderRadius: 4,
    borderWidth: 1,
    padding: 10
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
