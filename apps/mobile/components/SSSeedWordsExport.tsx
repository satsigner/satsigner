import { Stack } from 'expo-router'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSSeedLayout from '@/layouts/SSSeedLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { Key } from '@/types/models/Account'
import type { SecretReveal } from '@/types/ui/secretReveal'
import { splitMnemonicWords, toSeedLayoutCount } from '@/utils/seed'

import SSButton from './SSButton'
import SSClipboardCopy from './SSClipboardCopy'
import SSMnemonicGrid from './SSMnemonicGrid'
import SSModal from './SSModal'
import SSPinAuth from './SSPinAuth'
import SSScreenCaptureGuard from './SSScreenCaptureGuard'
import SSSeedQR from './SSSeedQR'
import SSText from './SSText'

const PIN_MAX_TRIES = 3

type SSSeedWordsExportProps = {
  children?: ReactNode
  /** Shown above the word count. */
  heading?: string
  keyName: string
  mnemonicWordList: Key['mnemonicWordList']
  reveal: SecretReveal
  title: string
  onAskForPin: () => void
  onBack: () => void
  onPinDismiss: () => void
  onPinSuccess: () => void
}

function SSSeedWordsExport({
  children,
  heading,
  keyName,
  mnemonicWordList,
  reveal,
  title,
  onAskForPin,
  onBack,
  onPinDismiss,
  onPinSuccess
}: SSSeedWordsExportProps) {
  const [seedQRModalVisible, setSeedQRModalVisible] = useState(false)
  const words =
    reveal.status === 'mnemonic' ? splitMnemonicWords(reveal.mnemonic) : []
  const mnemonic = words.join(' ')
  const wordListLabel = mnemonicWordList
    ? ` (${mnemonicWordList.replaceAll('_', ' ')})`
    : ''

  return (
    <SSMainLayout>
      <SSScreenCaptureGuard />
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>
              {title} - {keyName}
            </SSText>
          )
        }}
      />
      <ScrollView>
        <SSVStack gap="lg" style={styles.content}>
          {(reveal.status === 'locked' || reveal.status === 'dismissed') && (
            <SSVStack itemsCenter style={styles.message} gap="lg">
              <SSButton
                label={t('account.seed.enterPinToView')}
                variant="outline"
                onPress={onAskForPin}
              />
            </SSVStack>
          )}
          {reveal.status === 'empty' && (
            <SSVStack itemsCenter style={styles.message} gap="lg">
              <SSText center color="muted">
                {t('account.seed.noSeedAvailable')}
              </SSText>
              <SSButton label={t('common.back')} onPress={onBack} />
            </SSVStack>
          )}
          {reveal.status === 'wif' && (
            <SSVStack gap="md">
              <SSText center uppercase>
                {t('account.seed.viewPrivateKey')}
              </SSText>
              <SSText center color="muted">
                {t('account.seed.keepItSecret')}
              </SSText>
              <SSText center type="mono">
                {reveal.wif}
              </SSText>
              <SSClipboardCopy text={reveal.wif}>
                <SSButton label={t('common.copy')} variant="outline" />
              </SSClipboardCopy>
            </SSVStack>
          )}
          {reveal.status === 'mnemonic' && (
            <>
              <SSVStack gap="md">
                {!!heading && (
                  <SSText center uppercase>
                    {heading}
                  </SSText>
                )}
                <SSText center uppercase>
                  {words.length} {t('account.mnemonic.title')}
                  {wordListLabel}
                </SSText>
                <SSHStack style={styles.warning}>
                  <SSText uppercase color="muted">
                    {t('account.seed.keepItSecret')}
                  </SSText>
                </SSHStack>
              </SSVStack>
              <View style={styles.words}>
                <SSSeedLayout count={toSeedLayoutCount(words.length)}>
                  <SSMnemonicGrid words={words} />
                </SSSeedLayout>
              </View>
              <SSVStack gap="sm" style={styles.actions}>
                <SSHStack gap="sm">
                  <SSClipboardCopy text={mnemonic} style={styles.halfWidth}>
                    <SSButton label={t('common.copy')} variant="outline" />
                  </SSClipboardCopy>
                  <SSButton
                    label={t('account.seed.seedqr.title')}
                    variant="outline"
                    style={styles.halfWidth}
                    onPress={() => setSeedQRModalVisible(true)}
                  />
                </SSHStack>
                <SSButton
                  label={t('common.back')}
                  variant="ghost"
                  onPress={onBack}
                />
              </SSVStack>
            </>
          )}
        </SSVStack>
      </ScrollView>
      <SSModal
        visible={reveal.status === 'locked'}
        fullOpacity
        onClose={onPinDismiss}
      >
        {reveal.status === 'locked' && (
          <SSPinAuth
            passwordTitle={t('account.enter.password')}
            title={t('account.enter.pin')}
            onSuccess={onPinSuccess}
            onTriesOver={onBack}
            maxTries={PIN_MAX_TRIES}
          />
        )}
      </SSModal>
      <SSSeedQR
        mnemonic={mnemonic}
        mnemonicWordList={mnemonicWordList}
        visible={seedQRModalVisible}
        title={keyName}
        onClose={() => setSeedQRModalVisible(false)}
      />
      {children}
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  actions: {
    paddingTop: 32
  },
  content: {
    padding: 16
  },
  halfWidth: {
    flex: 0.5
  },
  message: {
    flex: 1,
    justifyContent: 'center'
  },
  warning: {
    justifyContent: 'center'
  },
  words: {
    marginBottom: 16,
    width: '100%'
  }
})

export default SSSeedWordsExport
