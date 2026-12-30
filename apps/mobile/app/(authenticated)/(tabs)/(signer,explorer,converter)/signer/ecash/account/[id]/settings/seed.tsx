import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { toast } from 'sonner-native'

import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSPinAuth from '@/components/SSPinAuth'
import SSScreenCaptureGuard from '@/components/SSScreenCaptureGuard'
import SSText from '@/components/SSText'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { getEcashMnemonic } from '@/storage/encrypted'
import { Colors } from '@/styles'
import { splitMnemonicWords } from '@/utils/seed'

async function fetchStoredMnemonic(targetAccountId: string) {
  try {
    const storedMnemonic = await getEcashMnemonic(targetAccountId)
    return {
      error: false as const,
      mnemonic: storedMnemonic ? storedMnemonic.trim() : ''
    }
  } catch {
    return { error: true as const, mnemonic: '' }
  }
}

export default function EcashSeedPage() {
  const { id: accountId } = useLocalSearchParams<{ id: string }>()
  const [mnemonic, setMnemonic] = useState<string | null>(null)
  const [isRevealed, setIsRevealed] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [showPinEntry, setShowPinEntry] = useState(false)

  async function loadStoredMnemonic(targetAccountId: string) {
    const result = await fetchStoredMnemonic(targetAccountId)
    if (result.error) {
      toast.error(t('account.seed.unableToDecrypt'))
      return
    }
    if (!result.mnemonic) {
      toast.error(t('account.seed.noSeedAvailable'))
      return
    }
    setMnemonic(result.mnemonic)
    setIsRevealed(true)
  }

  async function revealSeed() {
    if (!accountId) {
      setShowPinEntry(false)
      toast.error(t('account.seed.noSeedAvailable'))
      return
    }
    setIsLoading(true)
    await loadStoredMnemonic(accountId)
    setIsLoading(false)
    setShowPinEntry(false)
  }

  async function handleSuccessPin() {
    await revealSeed()
  }

  function handlePinTriesOver() {
    router.back()
  }

  function handleHide() {
    setMnemonic(null)
    setIsRevealed(false)
  }

  const words = splitMnemonicWords(mnemonic ?? '')

  return (
    <SSMainLayout>
      <SSScreenCaptureGuard />
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('ecash.account.seedWords')}</SSText>
          )
        }}
      />
      <ScrollView showsVerticalScrollIndicator={false}>
        <SSVStack gap="lg" style={styles.container}>
          <SSVStack gap="sm">
            <SSText color="muted" size="sm">
              {t('ecash.account.seedDisplayWarning')}
            </SSText>
          </SSVStack>

          {!isRevealed ? (
            <SSButton
              label={t('ecash.account.revealSeed')}
              onPress={() => setShowPinEntry(true)}
              variant="gradient"
              gradientType="special"
              loading={isLoading}
            />
          ) : (
            <SSVStack gap="md">
              <View style={styles.wordGrid}>
                {words.map((word, index) => (
                  <View key={`${index}-${word}`} style={styles.wordItem}>
                    <SSText color="muted" size="xs" style={styles.wordIndex}>
                      {index + 1}
                    </SSText>
                    <SSText weight="medium">{word}</SSText>
                  </View>
                ))}
              </View>
              <SSButton
                label={t('ecash.account.hideSeed')}
                onPress={handleHide}
                variant="outline"
              />
            </SSVStack>
          )}
        </SSVStack>
      </ScrollView>
      <SSModal
        visible={showPinEntry}
        fullOpacity
        onClose={() => setShowPinEntry(false)}
      >
        {showPinEntry && (
          <SSPinAuth
            passwordTitle={t('account.enter.password')}
            title={t('account.enter.pin')}
            onSuccess={handleSuccessPin}
            onTriesOver={handlePinTriesOver}
            maxTries={3}
          />
        )}
      </SSModal>
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: 60,
    paddingTop: 20
  },
  wordGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    width: '100%'
  },
  wordIndex: {
    minWidth: 20,
    textAlign: 'right'
  },
  wordItem: {
    alignItems: 'center',
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[800],
    borderRadius: 3,
    borderWidth: 1,
    flexBasis: '30%',
    flexDirection: 'row',
    flexGrow: 1,
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8
  }
})
