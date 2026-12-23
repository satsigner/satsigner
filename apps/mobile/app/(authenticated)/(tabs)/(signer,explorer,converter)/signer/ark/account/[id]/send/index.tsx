import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { SSIconSettings } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSCameraModal from '@/components/SSCameraModal'
import SSIconButton from '@/components/SSIconButton'
import SSPaste from '@/components/SSPaste'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import {
  HEADER_CHROME_EDGE_NUDGE,
  HEADER_CHROME_HIT_BOX,
  HEADER_CHROME_SETTINGS_ICON_SIZE
} from '@/constants/headerChrome'
import { useArkSendNavigation } from '@/hooks/useArkSendNavigation'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { DetectedContent } from '@/utils/contentDetector'

const ARK_SEND_CONTEXT = 'ark' as const
const HEADER_ICON_STROKE = '#828282'
const SETTINGS_BUTTON_STYLE = Platform.OS === 'android' && [
  HEADER_CHROME_HIT_BOX,
  { marginRight: -HEADER_CHROME_EDGE_NUDGE }
]

function openSettings() {
  router.navigate('/settings')
}

function ArkSendSettingsButton() {
  return (
    <SSIconButton style={SETTINGS_BUTTON_STYLE} onPress={openSettings}>
      <SSIconSettings
        height={HEADER_CHROME_SETTINGS_ICON_SIZE}
        stroke={HEADER_ICON_STROKE}
        width={HEADER_CHROME_SETTINGS_ICON_SIZE}
      />
    </SSIconButton>
  )
}

function ArkSendTitle() {
  return <SSText uppercase>{t('ark.send.title')}</SSText>
}

const SCREEN_OPTIONS = {
  headerRight: ArkSendSettingsButton,
  headerTitle: ArkSendTitle
}

export default function ArkSendEntryPage() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { handleContentReady, processDestination } = useArkSendNavigation(id)

  const [destination, setDestination] = useState('')
  const [cameraVisible, setCameraVisible] = useState(false)
  const [pasteVisible, setPasteVisible] = useState(false)
  const [isValidating, setIsValidating] = useState(false)

  async function handleScanned(content: DetectedContent) {
    setCameraVisible(false)
    await handleContentReady(content)
  }

  async function handlePasted(content: DetectedContent) {
    setPasteVisible(false)
    await handleContentReady(content)
  }

  async function handleContinue() {
    setIsValidating(true)
    await processDestination(destination).finally(() => setIsValidating(false))
  }

  return (
    <SSMainLayout>
      <Stack.Screen options={SCREEN_OPTIONS} />
      <SSScrollView>
        <SSVStack gap="lg" style={styles.container}>
          <SSVStack gap="xs">
            <SSText color="muted" size="xs" uppercase>
              {t('ark.send.destination')}
            </SSText>
            <SSTextInput
              align="left"
              value={destination}
              onChangeText={setDestination}
              placeholder={t('ark.send.destinationPlaceholder')}
              multiline
              numberOfLines={4}
              style={styles.input}
            />
          </SSVStack>
          <SSHStack gap="sm">
            <SSButton
              label={t('ark.send.paste')}
              onPress={() => setPasteVisible(true)}
              variant="subtle"
              style={styles.actionButton}
            />
            <SSButton
              label={t('ark.send.scan')}
              onPress={() => setCameraVisible(true)}
              variant="subtle"
              style={styles.actionButton}
            />
          </SSHStack>
          <View style={styles.continueWrapper}>
            <SSButton
              label={t('common.continue')}
              onPress={handleContinue}
              variant="secondary"
              disabled={destination.trim().length === 0 || isValidating}
              loading={isValidating}
            />
            <SSButton
              label={t('common.cancel')}
              onPress={() => router.back()}
              variant="ghost"
            />
          </View>
        </SSVStack>
      </SSScrollView>
      <SSCameraModal
        visible={cameraVisible}
        onClose={() => setCameraVisible(false)}
        onContentScanned={handleScanned}
        context={ARK_SEND_CONTEXT}
        title={t('ark.send.scanTitle')}
      />
      <SSPaste
        visible={pasteVisible}
        onClose={() => setPasteVisible(false)}
        onContentPasted={handlePasted}
        context={ARK_SEND_CONTEXT}
      />
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  actionButton: {
    flex: 1
  },
  container: {
    paddingBottom: 60,
    paddingTop: 20
  },
  continueWrapper: {
    gap: 12,
    marginTop: 16
  },
  input: {
    height: 120,
    textAlignVertical: 'top'
  }
})
