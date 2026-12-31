import { Stack } from 'expo-router'
import { useRef } from 'react'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import type { ViewInstance } from 'react-native'

import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'

import SSButton from './SSButton'
import SSClipboardCopy from './SSClipboardCopy'
import SSShareableQR from './SSShareableQR'
import SSShareButton from './SSShareButton'
import SSText from './SSText'

const QR_SIZE = 250

type SSKeyExportProps = {
  /** Shown between the title and the QR code once loaded. */
  children?: ReactNode
  /** The public key or descriptor. Empty when there is nothing to export. */
  content: string
  isLoading: boolean
  title: string
  onCancel: () => void
  onDownload: () => void
}

function SSKeyExport({
  children,
  content,
  isLoading,
  title,
  onCancel,
  onDownload
}: SSKeyExportProps) {
  const qrRef = useRef<ViewInstance>(null)
  const hasContent = !isLoading && !!content

  return (
    <ScrollView style={styles.scroll}>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => <SSText uppercase>{title}</SSText>
        }}
      />
      <SSVStack style={styles.content}>
        <SSText center uppercase color="muted">
          {title}
        </SSText>
        {!isLoading && children}
        <View style={styles.qrSection}>
          {isLoading && (
            <View style={styles.loading}>
              <SSText center color="muted">
                {t('common.loading')}
              </SSText>
            </View>
          )}
          {hasContent && (
            <SSShareableQR
              qrRef={qrRef}
              value={content}
              size={QR_SIZE}
              color={Colors.black}
              backgroundColor={Colors.white}
              containerStyle={styles.qrContainer}
              hideShareButton
            />
          )}
        </View>
        {hasContent && (
          <>
            <View style={styles.textContainer}>
              <SSText color="white" size="lg" type="mono" selectable>
                {content}
              </SSText>
            </View>
            <SSClipboardCopy text={content}>
              <SSButton label={t('common.copyToClipboard')} />
            </SSClipboardCopy>
            <SSButton
              label={t('common.downloadFile')}
              variant="secondary"
              onPress={onDownload}
            />
            <SSShareButton qrRef={qrRef} />
          </>
        )}
        <SSButton
          label={t('common.cancel')}
          variant="ghost"
          onPress={onCancel}
        />
      </SSVStack>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: {
    padding: 20
  },
  loading: {
    height: QR_SIZE,
    justifyContent: 'center'
  },
  qrContainer: {
    backgroundColor: Colors.white,
    borderRadius: 10,
    padding: 20
  },
  qrSection: {
    alignItems: 'center',
    marginVertical: 20
  },
  scroll: {
    width: '100%'
  },
  textContainer: {
    backgroundColor: Colors.gray[950],
    borderRadius: 5,
    padding: 10
  }
})

export default SSKeyExport
