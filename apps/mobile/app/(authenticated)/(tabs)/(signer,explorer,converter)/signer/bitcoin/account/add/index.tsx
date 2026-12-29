import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { DEFAULT_SCRIPT_VERSION } from '@/constants/account'
import useAccountNameValidation from '@/hooks/useAccountNameValidation'
import SSFormLayout from '@/layouts/SSFormLayout'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { useWifSweepDraftStore } from '@/store/wifSweepDraft'
import type { Account } from '@/types/models/Account'
import { getNextDisplayIndex } from '@/utils/account'

type AddAccountPolicyOption = NonNullable<Account['policyType']> | 'sweep'

export default function Add() {
  const router = useRouter()
  const network = useBlockchainStore((state) => state.selectedNetwork)
  const accounts = useAccountsStore((state) => state.accounts)
  const clearSweepDraft = useWifSweepDraftStore((state) => state.clearDraft)
  const [
    name,
    setAccountName,
    setAccountPolicyType,
    setDisplayIndex,
    setAccountNetwork,
    setKeyCount,
    setKeysRequired,
    setScriptVersion
  ] = useAccountBuilderStore(
    useShallow((state) => [
      state.name,
      state.setName,
      state.setPolicyType,
      state.setDisplayIndex,
      state.setNetwork,
      state.setKeyCount,
      state.setKeysRequired,
      state.setScriptVersion
    ])
  )

  const [localPolicyType, setLocalPolicyType] =
    useState<AddAccountPolicyOption>('singlesig')

  const {
    accountName,
    localAccountName,
    isValidName,
    isPseudoDuplicatedName,
    handleSetAccountName
  } = useAccountNameValidation({ name, network })

  const isSweepSelected = localPolicyType === 'sweep'
  const hasValidName = localAccountName !== '' && isValidName === 'valid'

  function handleOnPressContinue() {
    if (isSweepSelected) {
      clearSweepDraft()
      router.navigate('/signer/bitcoin/sweep')
      return
    }

    setAccountName(accountName)
    setAccountPolicyType(localPolicyType)
    setScriptVersion(DEFAULT_SCRIPT_VERSION)
    setDisplayIndex(getNextDisplayIndex(accounts))
    setAccountNetwork(network)

    if (localPolicyType === 'singlesig') {
      router.navigate('/signer/bitcoin/account/add/singleSig')
    } else if (localPolicyType === 'multisig') {
      router.navigate('/signer/bitcoin/account/add/multiSig')
    } else if (localPolicyType === 'watchonly') {
      router.navigate('/signer/bitcoin/account/add/watchOnly')
    }
  }

  function handleImportWifAccount() {
    clearSweepDraft()
    useAccountBuilderStore.getState().clearKeyState()
    setAccountName(accountName)
    setAccountPolicyType('singlesig')
    setKeyCount(1)
    setKeysRequired(1)
    setDisplayIndex(getNextDisplayIndex(accounts))
    setAccountNetwork(network)
    setScriptVersion(DEFAULT_SCRIPT_VERSION)
    router.navigate('/signer/bitcoin/account/add/import/wif/0')
  }

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => <SSText uppercase>{t('account.add')}</SSText>
        }}
      />
      <SSVStack gap="lg" justifyBetween>
        <SSFormLayout>
          <SSFormLayout.Item>
            <SSFormLayout.Label label={t('account.name')} />
            <SSTextInput
              value={localAccountName}
              status={isValidName}
              onChangeText={handleSetAccountName}
              error={
                isValidName === 'invalid'
                  ? t('account.error.nameDuplicated')
                  : ''
              }
              warning={
                isPseudoDuplicatedName
                  ? t('account.error.namePseudoDuplicated')
                  : ''
              }
            />
          </SSFormLayout.Item>
          <View style={{ marginTop: 24 }}>
            <SSFormLayout.Item>
              <SSFormLayout.Label
                label={t('account.policy.title')}
                center={false}
              />
              <SSVStack>
                <SSCheckbox
                  label={t('account.policy.singleSignature.title')}
                  description={t('account.policy.singleSignature.description')}
                  selected={localPolicyType === 'singlesig'}
                  onPress={() => setLocalPolicyType('singlesig')}
                />
                <SSCheckbox
                  label={t('account.policy.multiSignature.title')}
                  description={t('account.policy.multiSignature.description')}
                  selected={localPolicyType === 'multisig'}
                  onPress={() => setLocalPolicyType('multisig')}
                />
                <SSCheckbox
                  label={t('account.policy.watchOnly.title')}
                  description={t('account.policy.watchOnly.description')}
                  selected={localPolicyType === 'watchonly'}
                  onPress={() => setLocalPolicyType('watchonly')}
                />
                <SSCheckbox
                  label={t('account.policy.sweep.title')}
                  description={t('account.policy.sweep.description')}
                  selected={localPolicyType === 'sweep'}
                  onPress={() => setLocalPolicyType('sweep')}
                />
              </SSVStack>
            </SSFormLayout.Item>
          </View>
        </SSFormLayout>
        <SSVStack>
          <SSButton
            variant="secondary"
            label={
              isSweepSelected
                ? t('account.policy.sweep.sweepExisting')
                : t('common.continue')
            }
            disabled={!isSweepSelected && !hasValidName}
            onPress={handleOnPressContinue}
          />
          {isSweepSelected ? (
            <SSButton
              label={t('account.policy.sweep.importNew')}
              disabled={!hasValidName}
              onPress={handleImportWifAccount}
            />
          ) : null}
          <SSButton
            variant="ghost"
            label={t('common.cancel')}
            onPress={() => router.back()}
          />
        </SSVStack>
      </SSVStack>
    </SSMainLayout>
  )
}
