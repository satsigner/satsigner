import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { ScrollView } from 'react-native'
import { KeychainKind } from 'react-native-bdk-sdk'
import { useShallow } from 'zustand/react/shallow'

import { getDescriptorString } from '@/api/bdk'
import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import type { Account, Secret } from '@/types/models/Account'
import type { ImportDescriptorSearchParams } from '@/types/navigation/searchParams'
import { getExtendedKeyFromDescriptor } from '@/utils/bip32'
import { appNetworkToBdkNetwork } from '@/utils/bitcoin'
import { decryptAccountKeySecret } from '@/utils/decryption'

function ImportDescriptorFromAccount() {
  const router = useRouter()
  const { keyIndex } = useLocalSearchParams<ImportDescriptorSearchParams>()
  const accounts = useAccountsStore((state) => state.accounts)
  const [
    setKey,
    setExternalDescriptor,
    updateKeyFingerprint,
    setKeyDerivationPath,
    setExtendedPublicKey,
    clearKeyState
  ] = useAccountBuilderStore(
    useShallow((state) => [
      state.setKey,
      state.setExternalDescriptor,
      state.updateKeyFingerprint,
      state.setKeyDerivationPath,
      state.setExtendedPublicKey,
      state.clearKeyState
    ])
  )
  const network = useBlockchainStore((state) => state.selectedNetwork)

  // A protected account's seed stays behind its password, so it cannot be
  // copied into another account's key.
  const singleSignatureAccounts = useMemo(
    () =>
      accounts.filter(
        (account) =>
          account.policyType === 'singlesig' && !account.passwordProtected
      ),
    [accounts]
  )

  const [selectedAccountId, setSelectedAccountId] = useState<Account['id']>()
  const [loading, setLoading] = useState(false)

  async function handlePressCreate() {
    setLoading(true)
    await handleCreate()
    setLoading(false)
  }

  async function handleCreate() {
    const chosenAccount = accounts.find(
      (account) => account.id === selectedAccountId
    )
    if (!chosenAccount) {
      return
    }

    const [firstKey] = chosenAccount.keys
    let accountSecret: Secret
    try {
      accountSecret = await decryptAccountKeySecret(chosenAccount.id, 0)
    } catch {
      return
    }

    const { creationType } = firstKey
    let externalDescriptorString: Secret['externalDescriptor']

    if (creationType !== 'importDescriptor') {
      const { mnemonic } = accountSecret
      const { scriptVersion } = firstKey
      const { passphrase } = accountSecret
      if (!mnemonic || !scriptVersion) {
        return
      }

      externalDescriptorString = await getDescriptorString(
        mnemonic,
        scriptVersion,
        KeychainKind.External,
        passphrase,
        appNetworkToBdkNetwork(network)
      )
    } else {
      if (!accountSecret.externalDescriptor) {
        return
      }
      externalDescriptorString = accountSecret.externalDescriptor
    }

    if (!externalDescriptorString) {
      return
    }

    setExternalDescriptor(externalDescriptorString)
    const extendedPublicKey = getExtendedKeyFromDescriptor(
      externalDescriptorString
    )
    setExtendedPublicKey(extendedPublicKey)
    setKey(Number(keyIndex))
    if (firstKey.fingerprint) {
      updateKeyFingerprint(Number(keyIndex), firstKey.fingerprint)
    }
    if (firstKey.derivationPath) {
      setKeyDerivationPath(Number(keyIndex), firstKey.derivationPath)
    }
    setKey(Number(keyIndex))
    clearKeyState()
    router.dismiss(3)
  }

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('account.import.fromOtherWallet')}</SSText>
          )
        }}
      />
      <SSVStack justifyBetween>
        <ScrollView>
          <SSVStack gap="lg">
            <SSText center>{t('account.import.existingSingleWallet')}</SSText>
            {singleSignatureAccounts.map((account) => (
              <SSHStack key={account.name}>
                <SSCheckbox
                  selected={selectedAccountId === account.id}
                  onPress={() => setSelectedAccountId(account.id)}
                />
                <SSPressable onPress={() => setSelectedAccountId(account.id)}>
                  <SSVStack gap="none">
                    <SSText size="xxs">{account.keys[0].fingerprint}</SSText>
                    <SSText style={{ lineHeight: 19 }} size="2xl">
                      {account.name}
                    </SSText>
                  </SSVStack>
                </SSPressable>
              </SSHStack>
            ))}
          </SSVStack>
        </ScrollView>
        <SSVStack>
          <SSButton
            variant="secondary"
            uppercase
            label={t('common.create')}
            disabled={!selectedAccountId}
            loading={loading}
            onPress={handlePressCreate}
          />
          <SSButton
            variant="ghost"
            uppercase
            label={t('common.cancel')}
            onPress={() => router.back()}
          />
        </SSVStack>
      </SSVStack>
    </SSMainLayout>
  )
}

export default ImportDescriptorFromAccount
