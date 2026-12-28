import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import type { ViewInstance } from 'react-native'

import { SSIconEyeOn } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSShareableQR from '@/components/SSShareableQR'
import SSShareButton from '@/components/SSShareButton'
import SSText from '@/components/SSText'
import { useAccountPublicKeys } from '@/hooks/useAccountPublicKeys'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { Colors } from '@/styles'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { isElectrumDerivationPath } from '@/utils/bip39'
import {
  convertKeyFormat,
  getNetworkKeyFormatName,
  getPubkeyExportFormats
} from '@/utils/bitcoin'
import type { PubkeyExportFormat } from '@/utils/bitcoin'
import { shareFile } from '@/utils/filesystem'

export default function ExportPubkeys() {
  const { id: accountId } = useLocalSearchParams<AccountSearchParams>()

  const account = useAccountsStore((state) =>
    state.accounts.find((_account) => _account.id === accountId)
  )
  const network = useBlockchainStore((state) => state.selectedNetwork)

  const qrRef = useRef<ViewInstance>(null)
  const pubkeyFormats = account
    ? getPubkeyExportFormats(account.policyType, account.keys[0]?.scriptVersion)
    : []
  const [pubkeyFormat, setPubkeyFormat] = useState<PubkeyExportFormat>('xpub')
  const {
    data: rawPubkeys = [],
    isError,
    isLoading
  } = useAccountPublicKeys(account, network)
  // A key imported as a zpub is stored as one: it is converted for xpub too.
  const exportContent = rawPubkeys
    .map((key) => convertKeyFormat(key, pubkeyFormat, network))
    .join('\n')

  function exportPubkeys() {
    if (!account) {
      return
    }
    const date = new Date().toISOString().slice(0, -5)
    const ext = 'txt'
    const filename = `PublicKeys_${accountId}_${date}.${ext}`
    shareFile({
      dialogTitle: t('export.file.save'),
      fileContent: exportContent,
      filename,
      mimeType: `text/plain`
    })
  }

  if (!account) {
    return <Redirect href="/" />
  }

  return (
    <ScrollView style={{ width: '100%' }}>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => (
            <SSHStack gap="sm">
              <SSText uppercase>{account.name}</SSText>
              {account.policyType === 'watchonly' && (
                <SSIconEyeOn stroke="#fff" height={16} width={16} />
              )}
            </SSHStack>
          )
        }}
      />
      <SSVStack style={{ padding: 20 }}>
        <SSText center uppercase color="muted">
          {t('account.export.pubkeys')}
        </SSText>
        {isElectrumDerivationPath(account.keys[0]?.derivationPath || '') && (
          <View style={styles.electrumWarning}>
            <SSText style={styles.electrumWarningText}>
              {t('bitcoin.electrumSeedNote')}
            </SSText>
          </View>
        )}
        {!isLoading && rawPubkeys.length > 0 && (
          <SSHStack style={{ gap: 10, justifyContent: 'center' }}>
            {pubkeyFormats.map((format) => (
              <SSButton
                key={format}
                label={t(
                  `account.seed.formatButtons.${getNetworkKeyFormatName(format, network)}`
                )}
                variant={pubkeyFormat === format ? 'secondary' : 'default'}
                onPress={() => setPubkeyFormat(format)}
                style={{ flex: 1 }}
              />
            ))}
          </SSHStack>
        )}
        {isError && (
          <SSText center color="muted">
            {t('account.export.pubkeysFailed')}
          </SSText>
        )}
        {!isLoading && !isError && rawPubkeys.length === 0 && (
          <SSText center color="muted">
            {t('account.export.pubkeysNone')}
          </SSText>
        )}
        <View style={{ alignItems: 'center', marginVertical: 20 }}>
          {isLoading ? (
            <ActivityIndicator size="large" color={Colors.gray[400]} />
          ) : exportContent ? (
            <SSShareableQR
              qrRef={qrRef}
              value={exportContent}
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
        {!isLoading && exportContent && (
          <>
            <View
              style={{
                backgroundColor: Colors.gray[950],
                borderRadius: 5,
                padding: 10
              }}
            >
              <SSText color="white" size="lg" type="mono">
                {exportContent}
              </SSText>
            </View>
            <SSClipboardCopy text={exportContent}>
              <SSButton
                label={t('common.copyToClipboard')}
                onPress={() => true}
              />
            </SSClipboardCopy>
            <SSButton
              label={t('common.downloadFile')}
              variant="secondary"
              onPress={exportPubkeys}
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

const styles = StyleSheet.create({
  electrumWarning: {
    borderColor: Colors.warning,
    borderRadius: 5,
    borderWidth: 1,
    padding: 10
  },
  electrumWarningText: {
    color: Colors.warning
  }
})
