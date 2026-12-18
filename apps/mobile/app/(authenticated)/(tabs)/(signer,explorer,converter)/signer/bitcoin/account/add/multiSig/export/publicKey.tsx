import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import type { ViewInstance } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSButton from '@/components/SSButton'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSShareableQR from '@/components/SSShareableQR'
import SSShareButton from '@/components/SSShareButton'
import SSText from '@/components/SSText'
import { useAsyncEffect } from '@/hooks/useAsyncEffect'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import { useBlockchainStore } from '@/store/blockchain'
import { Colors } from '@/styles'
import { getExtendedKeyFromDescriptor } from '@/utils/bip32'
import {
  convertKeyFormat,
  getNetworkKeyFormatName,
  getPubkeyExportFormats
} from '@/utils/bitcoin'
import type { PubkeyExportFormat } from '@/utils/bitcoin'
import { decryptAccountKeySecret, decryptKeySecret } from '@/utils/decryption'
import { shareFile } from '@/utils/filesystem'

export default function PublicKeyPage() {
  const { keyIndex } = useLocalSearchParams<{ keyIndex: string }>()
  const router = useRouter()
  const network = useBlockchainStore((state) => state.selectedNetwork)
  const [getAccountData] = useAccountBuilderStore(
    useShallow((state) => [state.getAccountData])
  )

  const keyScriptVersion = useAccountBuilderStore(
    (state) => state.keys[Number(keyIndex || 0)]?.scriptVersion
  )
  const scriptVersion = keyScriptVersion || 'P2WPKH'

  const [isLoading, setIsLoading] = useState(true)
  const qrRef = useRef<ViewInstance>(null)
  const [selectedFormat, setSelectedFormat] =
    useState<PubkeyExportFormat>('xpub')
  const [rawPublicKey, setRawPublicKey] = useState('')

  function convertPublicKeyFormat(
    publicKey: string,
    targetFormat: PubkeyExportFormat
  ) {
    const validPrefixes = [
      'xpub',
      'ypub',
      'zpub',
      'vpub',
      'tpub',
      'upub',
      'vpub',
      'wpub'
    ]
    const hasValidPrefix = validPrefixes.some((prefix) =>
      publicKey.startsWith(prefix)
    )
    if (!hasValidPrefix) {
      return publicKey
    }
    return convertKeyFormat(publicKey, targetFormat, network)
  }

  async function getPublicKey() {
    if (!keyIndex) {
      return
    }
    const accountData = getAccountData()
    const keyIndexNum = Number.parseInt(keyIndex, 10)
    const key = accountData.keys[keyIndexNum]
    if (!key) {
      toast.error('Key not found')
      return
    }
    const secret = key.secret
      ? await decryptKeySecret(key)
      : await decryptAccountKeySecret(accountData.id, keyIndexNum)
    const publicKeyString =
      secret.extendedPublicKey ??
      (secret.externalDescriptor
        ? getExtendedKeyFromDescriptor(secret.externalDescriptor)
        : '')
    if (!publicKeyString) {
      toast.error('Could not extract public key')
      return
    }
    setRawPublicKey(publicKeyString)
  }

  useAsyncEffect(async () => {
    setIsLoading(true)
    await getPublicKey()
      .catch(() => {
        toast.error('Failed to get public key')
      })
      .finally(() => setIsLoading(false))
  }, [keyIndex, network, selectedFormat, convertPublicKeyFormat])

  const publicKey = rawPublicKey
    ? convertPublicKeyFormat(rawPublicKey, selectedFormat)
    : ''

  function exportPublicKey() {
    const accountData = getAccountData()
    const date = new Date().toISOString().slice(0, -5)
    const ext = 'txt'
    const filename = `PublicKey_${accountData.name}_Key${
      Number.parseInt(keyIndex || '0', 10) + 1
    }_${getNetworkKeyFormatName(selectedFormat, network).toUpperCase()}_${date}.${ext}`
    shareFile({
      dialogTitle: t('export.file.save'),
      fileContent: publicKey,
      filename,
      mimeType: `text/plain`
    })
  }

  // Keys being added here are multisig keys.
  const formats = getPubkeyExportFormats('multisig', scriptVersion)

  return (
    <ScrollView style={{ width: '100%' }}>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => <SSText uppercase>{t('common.publicKeys')}</SSText>
        }}
      />
      <SSVStack style={{ padding: 20 }}>
        <SSText center uppercase color="muted">
          {t('common.publicKeys')}
        </SSText>

        {/* Format Selection Buttons */}
        {!isLoading && rawPublicKey && (
          <SSVStack gap="sm">
            <SSHStack style={{ justifyContent: 'center' }} gap="sm">
              {formats.map((format) => (
                <SSButton
                  key={format}
                  label={t(
                    `account.seed.formatButtons.${getNetworkKeyFormatName(format, network)}`
                  )}
                  variant={selectedFormat === format ? 'secondary' : 'default'}
                  onPress={() => setSelectedFormat(format)}
                  style={{ flex: 1 }}
                />
              ))}
            </SSHStack>
          </SSVStack>
        )}

        {/* QR Code */}
        <View style={{ alignItems: 'center', marginVertical: 20 }}>
          {isLoading ? (
            <View style={{ height: 250, justifyContent: 'center' }}>
              <SSText center color="muted">
                Loading...
              </SSText>
            </View>
          ) : publicKey ? (
            <SSShareableQR
              qrRef={qrRef}
              value={publicKey}
              size={250}
              color="black"
              backgroundColor="white"
              containerStyle={{
                backgroundColor: 'white',
                borderRadius: 10,
                padding: 20
              }}
              hideShareButton
            />
          ) : null}
        </View>
        {/* Public Key Text */}
        {!isLoading && publicKey && (
          <>
            <View
              style={{
                backgroundColor: Colors.gray[950],
                borderRadius: 5,
                padding: 10
              }}
            >
              <SSText color="white" size="lg" type="mono" selectable>
                {publicKey}
              </SSText>
            </View>

            {/* Action Buttons */}
            <SSClipboardCopy text={publicKey}>
              <SSButton
                label={t('common.copyToClipboard')}
                onPress={() => true}
              />
            </SSClipboardCopy>
            <SSButton
              label={t('common.downloadFile')}
              variant="secondary"
              onPress={exportPublicKey}
            />
            <SSShareButton qrRef={qrRef} />
          </>
        )}
        <SSButton
          label={t('common.cancel')}
          variant="ghost"
          onPress={() => router.back()}
        />
      </SSVStack>
    </ScrollView>
  )
}
