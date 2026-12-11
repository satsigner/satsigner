import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { toast } from 'sonner-native'

import SSAccountPasswordPrompt from '@/components/SSAccountPasswordPrompt'
import SSButton from '@/components/SSButton'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSModal from '@/components/SSModal'
import SSPinAuth from '@/components/SSPinAuth'
import SSScreenCaptureGuard from '@/components/SSScreenCaptureGuard'
import SSSeedQR from '@/components/SSSeedQR'
import SSText from '@/components/SSText'
import { useAccountPasswordPrompt } from '@/hooks/useAccountPasswordPrompt'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSSeedLayout from '@/layouts/SSSeedLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { Colors } from '@/styles'
import type { Account, Key, UnlockedSecret } from '@/types/models/Account'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { resolveKeySecret } from '@/utils/accountSigning'
import { wifFromStoredSecret } from '@/utils/wif'

// The PIN is asked once per visit: account updates (sync progress, labels)
// must not lock the secret again while it is shown.
type SecretReveal =
  | { status: 'locked' }
  | { status: 'dismissed' }
  | { status: 'revealed'; mnemonic: string; wif: string }
  | { status: 'empty' }

function toReveal(
  key: Key,
  secret: UnlockedSecret,
  network: Account['network']
): SecretReveal {
  if (key.creationType === 'importWif') {
    const wif = wifFromStoredSecret(secret, network) || ''
    return wif ? { mnemonic: '', status: 'revealed', wif } : { status: 'empty' }
  }
  const mnemonic = secret.mnemonic || ''
  return mnemonic
    ? { mnemonic, status: 'revealed', wif: '' }
    : { status: 'empty' }
}

const DECIMAL_INDEX_PATTERN = /^\d+$/
const MNEMONIC_COLUMNS = 3
const VALID_SEED_COUNTS = [12, 15, 18, 21, 24] as const

function parseKeyIndex(raw: string | string[] | undefined): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (value === undefined || value === '') {
    return 0
  }
  if (!DECIMAL_INDEX_PATTERN.test(value)) {
    return null
  }
  return Number.parseInt(value, 10)
}

function splitMnemonicWords(mnemonic: string): string[] {
  return mnemonic.replaceAll(',', ' ').trim().split(/\s+/).filter(Boolean)
}

function toSeedLayoutCount(wordCount: number): 12 | 15 | 18 | 21 | 24 {
  for (const count of VALID_SEED_COUNTS) {
    if (wordCount <= count) {
      return count
    }
  }
  return 24
}

export default function SeedWordsPage() {
  const { id: accountId, keyIndex } = useLocalSearchParams<
    AccountSearchParams & { keyIndex?: string | string[] }
  >()

  const account = useAccountsStore((state) =>
    state.accounts.find((_account) => _account.id === accountId)
  )

  const keyIndexNum = parseKeyIndex(keyIndex)
  const key = keyIndexNum !== null ? account?.keys[keyIndexNum] : undefined

  if (!account || !key || keyIndexNum === null) {
    return <Redirect href="/" />
  }

  return (
    <SeedWordsContent
      key={`${account.id}:${keyIndexNum}`}
      account={account}
      keyData={key}
      keyIndexNum={keyIndexNum}
    />
  )
}

type SeedWordsContentProps = {
  account: Account
  keyData: Key
  keyIndexNum: number
}

function SeedWordsContent({
  account,
  keyData: key,
  keyIndexNum
}: SeedWordsContentProps) {
  const [reveal, setReveal] = useState<SecretReveal>({ status: 'locked' })
  const passwordPrompt = useAccountPasswordPrompt()
  const [seedQRModalVisible, setSeedQRModalVisible] = useState(false)
  const mnemonic = reveal.status === 'revealed' ? reveal.mnemonic : ''
  const wif = reveal.status === 'revealed' ? reveal.wif : ''
  const noMnemonicAvailable = reveal.status === 'empty'
  const words = mnemonic ? splitMnemonicWords(mnemonic) : []
  const normalizedMnemonic = words.join(' ')
  const displayWordCount = words.length || key.mnemonicWordCount || 24

  // After the PIN, a protected account also asks for its password.
  async function handleSuccessPin() {
    setReveal({ status: 'dismissed' })
    try {
      const secret = await resolveKeySecret({
        account,
        keyIndex: keyIndexNum,
        reason: t('accountPassword.reason.export'),
        requestSecrets: passwordPrompt.requestAccountSecrets
      })
      if (!secret) {
        return
      }
      setReveal(toReveal(key, secret, account.network))
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown reason'
      toast.error(`${t('account.seed.unableToDecrypt')}: ${reason}`)
      setReveal({ status: 'dismissed' })
    }
  }

  // A cancelled prompt can be opened again without leaving the screen.
  function askForPin() {
    setReveal({ status: 'locked' })
  }

  function handlePinTriesOver() {
    router.back()
  }

  return (
    <SSMainLayout>
      <SSScreenCaptureGuard />
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>
              {key.creationType === 'importWif'
                ? t('account.seed.viewPrivateKey')
                : t('account.seed.viewSeedWords')}{' '}
              - {key.name || `Key ${keyIndexNum + 1}`}
            </SSText>
          )
        }}
      />
      <ScrollView>
        <SSVStack gap="lg" style={{ padding: 16 }}>
          {noMnemonicAvailable ? (
            <SSVStack
              itemsCenter
              style={{ flex: 1, justifyContent: 'center' }}
              gap="lg"
            >
              <SSText center color="muted">
                {t('account.seed.noSeedAvailable')}
              </SSText>
              <SSButton
                label={t('common.back')}
                onPress={() => router.back()}
              />
            </SSVStack>
          ) : wif ? (
            <SSVStack gap="md">
              <SSText center uppercase>
                {t('account.seed.viewPrivateKey')}
              </SSText>
              <SSText center color="muted">
                {t('account.seed.keepItSecret')}
              </SSText>
              <SSText center type="mono">
                {wif}
              </SSText>
              <SSClipboardCopy text={wif}>
                <SSButton label={t('common.copy')} variant="outline" />
              </SSClipboardCopy>
            </SSVStack>
          ) : mnemonic ? (
            <>
              <SSVStack gap="md">
                <SSText center uppercase>
                  {key.name || `Key ${keyIndexNum + 1}`}
                </SSText>
                <SSText center uppercase>
                  {displayWordCount} {t('account.mnemonic.title')}
                  {key.mnemonicWordList
                    ? ` (${key.mnemonicWordList.replaceAll('_', ' ')})`
                    : ''}
                </SSText>
                <SSHStack style={{ justifyContent: 'center' }}>
                  <SSText uppercase color="muted">
                    {t('account.seed.keepItSecret')}
                  </SSText>
                </SSHStack>
              </SSVStack>

              <View style={styles.mnemonicWordsContainer}>
                <SSSeedLayout count={toSeedLayoutCount(words.length)}>
                  <View style={styles.mnemonicGrid}>
                    {Array.from({ length: MNEMONIC_COLUMNS }).map(
                      (_, colIndex) => {
                        const totalWords = words.length
                        const wordsPerColumn = Math.ceil(
                          totalWords / MNEMONIC_COLUMNS
                        )
                        const isLastColumn = colIndex === MNEMONIC_COLUMNS - 1
                        const wordsInThisColumn = isLastColumn
                          ? totalWords - wordsPerColumn * (MNEMONIC_COLUMNS - 1)
                          : wordsPerColumn

                        return (
                          <View key={colIndex} style={styles.mnemonicColumn}>
                            {Array.from({ length: wordsPerColumn }).map(
                              (_, rowIndex) => {
                                const wordIndex =
                                  colIndex * wordsPerColumn + rowIndex
                                const word =
                                  wordIndex < words.length &&
                                  rowIndex < wordsInThisColumn
                                    ? words[wordIndex]
                                    : null

                                return word ? (
                                  <View
                                    key={rowIndex}
                                    style={styles.mnemonicWordContainer}
                                  >
                                    <SSHStack
                                      style={styles.mnemonicWordInnerContainer}
                                      gap="sm"
                                    >
                                      <SSText
                                        size="sm"
                                        color="muted"
                                        style={styles.wordIndex}
                                      >
                                        {(wordIndex + 1)
                                          .toString()
                                          .padStart(2, '0')}
                                      </SSText>
                                      <SSText size="md" style={styles.wordText}>
                                        {word}
                                      </SSText>
                                    </SSHStack>
                                  </View>
                                ) : null
                              }
                            )}
                          </View>
                        )
                      }
                    )}
                  </View>
                </SSSeedLayout>
              </View>

              <SSVStack gap="sm" style={{ paddingTop: 32 }}>
                <SSHStack gap="sm">
                  <SSButton
                    label={t('account.seed.seedqr.title')}
                    variant="outline"
                    style={{ flex: 0.5 }}
                    onPress={() => setSeedQRModalVisible(true)}
                  />
                  <SSClipboardCopy
                    text={normalizedMnemonic}
                    style={{ flex: 0.5 }}
                  >
                    <SSButton label={t('common.copy')} variant="outline" />
                  </SSClipboardCopy>
                </SSHStack>
                <SSButton
                  label={t('common.back')}
                  variant="ghost"
                  onPress={() => router.back()}
                />
              </SSVStack>
            </>
          ) : (
            <SSVStack
              itemsCenter
              style={{ flex: 1, justifyContent: 'center' }}
              gap="lg"
            >
              <SSButton
                label={t('account.seed.enterPinToView')}
                variant="outline"
                onPress={askForPin}
              />
            </SSVStack>
          )}
        </SSVStack>
      </ScrollView>
      <SSModal
        visible={reveal.status === 'locked'}
        fullOpacity
        onClose={() => setReveal({ status: 'dismissed' })}
      >
        {reveal.status === 'locked' && (
          <SSPinAuth
            title={t('account.enter.pin')}
            onSuccess={handleSuccessPin}
            onTriesOver={handlePinTriesOver}
            maxTries={3}
          />
        )}
      </SSModal>
      <SSSeedQR
        mnemonic={normalizedMnemonic}
        mnemonicWordList={key.mnemonicWordList}
        visible={seedQRModalVisible}
        title={key.name || `Key ${keyIndexNum + 1}`}
        onClose={() => setSeedQRModalVisible(false)}
      />
      <SSAccountPasswordPrompt
        error={passwordPrompt.prompt.error}
        onCancel={passwordPrompt.cancel}
        onSubmit={passwordPrompt.submit}
        reason={passwordPrompt.prompt.reason}
        submitting={passwordPrompt.prompt.submitting}
        visible={passwordPrompt.prompt.visible}
      />
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  mnemonicColumn: {
    flex: 1,
    maxWidth: '32%'
  },
  mnemonicGrid: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    width: '100%'
  },
  mnemonicWordContainer: {
    height: 48,
    marginBottom: 8
  },
  mnemonicWordInnerContainer: {
    alignItems: 'center',
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[800],
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    padding: 3
  },
  mnemonicWordsContainer: {
    marginBottom: 16,
    width: '100%'
  },
  wordIndex: {
    lineHeight: 20,
    minWidth: 24,
    textAlign: 'center'
  },
  wordText: {
    flex: 1,
    lineHeight: 20,
    textAlign: 'left'
  }
})
