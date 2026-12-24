import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSBip38Unlock from '@/components/SSBip38Unlock'
import SSButton from '@/components/SSButton'
import SSCameraModal from '@/components/SSCameraModal'
import SSScreenCaptureGuard from '@/components/SSScreenCaptureGuard'
import SSScriptVersionModal from '@/components/SSScriptVersionModal'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import useAccountBuilderFinish from '@/hooks/useAccountBuilderFinish'
import useAccountNameValidation from '@/hooks/useAccountNameValidation'
import SSFormLayout from '@/layouts/SSFormLayout'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { useWifSweepDraftStore } from '@/store/wifSweepDraft'
import type { Bip38UnlockedWif } from '@/types/bips/38'
import type { ScriptVersionType } from '@/types/models/Script'
import type { WifScriptLimitReason } from '@/types/models/Wif'
import type { ImportWifSearchParams } from '@/types/navigation/searchParams'
import { getNextDisplayIndex } from '@/utils/account'
import { isBip38 } from '@/utils/bip38'
import type { DetectedContent } from '@/utils/contentDetector'
import { InvalidInputError } from '@/utils/errors'
import {
  decodeWif,
  privateKeyFromScan,
  requireWifImportSecret,
  scriptVersionForWifImport,
  wifInputError,
  wifScriptLimits
} from '@/utils/wif'

function wifScriptReason(reason: WifScriptLimitReason) {
  if (reason === 'uncompressed') {
    return t('account.import.wif.script.uncompressed')
  }
  return t('account.import.wif.script.unsupported')
}

export default function ImportWif() {
  const { keyIndex } = useLocalSearchParams<ImportWifSearchParams>()
  const router = useRouter()
  const accounts = useAccountsStore((state) => state.accounts)
  const [
    name,
    scriptVersion,
    clearAccount,
    setAccountName,
    setPolicyType,
    setKeyCount,
    setKeysRequired,
    setDisplayIndex,
    setNetwork,
    setCreationType,
    setScriptVersion,
    setExternalDescriptor,
    setPrivateKey,
    setKey,
    getAccountData,
    clearKeyState,
    resetKey
  ] = useAccountBuilderStore(
    useShallow((state) => [
      state.name,
      state.scriptVersion,
      state.clearAccount,
      state.setName,
      state.setPolicyType,
      state.setKeyCount,
      state.setKeysRequired,
      state.setDisplayIndex,
      state.setNetwork,
      state.setCreationType,
      state.setScriptVersion,
      state.setExternalDescriptor,
      state.setPrivateKey,
      state.setKey,
      state.getAccountData,
      state.clearKeyState,
      state.resetKey
    ])
  )
  const network = useBlockchainStore((state) => state.selectedNetwork)
  const { accountBuilderFinish, loading } = useAccountBuilderFinish()
  const [draftRawKey, clearSweepDraft] = useWifSweepDraftStore(
    useShallow((state) => [state.rawKey, state.clearDraft])
  )

  const [wif, setWif] = useState(() => draftRawKey ?? '')
  const [cameraVisible, setCameraVisible] = useState(false)
  const [scriptVersionModalVisible, setScriptVersionModalVisible] =
    useState(false)

  // Set once: the import fills in the name, which must not take the field away
  const [needsAccountName] = useState(!name)
  const {
    localAccountName,
    isValidName,
    isPseudoDuplicatedName,
    handleSetAccountName,
    requireValidAccountName
  } = useAccountNameValidation({ name, network })

  const isEncrypted = isBip38(wif)
  const decoded = decodeWif(wif, network)
  const limits = decoded.ok ? wifScriptLimits(decoded.compressed) : []
  const importScript = decoded.ok
    ? scriptVersionForWifImport(scriptVersion, decoded.compressed)
    : scriptVersion
  const canImport =
    decoded.ok &&
    (!needsAccountName || (localAccountName !== '' && isValidName === 'valid'))

  function applyWifValue(text: string) {
    setWif(text)
    const next = decodeWif(text, network)
    if (!next.ok) {
      return
    }
    const allowed = scriptVersionForWifImport(scriptVersion, next.compressed)
    if (allowed !== scriptVersion) {
      setScriptVersion(allowed)
    }
  }

  function handleBip38Unlocked(unlocked: Bip38UnlockedWif) {
    applyWifValue(unlocked.wif)
  }

  function handleQrScanned(content: DetectedContent) {
    setCameraVisible(false)
    try {
      applyWifValue(privateKeyFromScan(content))
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t('account.import.wif.invalid')
      )
    }
  }

  function handleSelectScript(next: ScriptVersionType) {
    setScriptVersion(next)
    setScriptVersionModalVisible(false)
  }

  // Wallet errors can quote the descriptor, which holds the private key, so
  // only input errors show their own message.
  function discardFailedImport(error: unknown) {
    clearKeyState()
    resetKey(Number(keyIndex))
    toast.error(
      error instanceof InvalidInputError
        ? error.message
        : t('account.import.error.generic')
    )
  }

  function openCreatedAccount(
    data: Awaited<ReturnType<typeof accountBuilderFinish>>
  ) {
    if (!data || !data.wallet) {
      throw new Error(t('account.import.error.generic'))
    }
    clearSweepDraft()
    router.navigate(
      `/signer/bitcoin/account/add/created/${data.accountWithEncryptedSecret.id}`
    )
    setTimeout(clearAccount, 1500)
  }

  function startSingleKeyAccount() {
    setAccountName(requireValidAccountName())
    setPolicyType('singlesig')
    setKeyCount(1)
    setKeysRequired(1)
    setDisplayIndex(getNextDisplayIndex(accounts))
    setNetwork(network)
  }

  async function handleImport() {
    try {
      const secret = requireWifImportSecret(decoded, importScript)
      if (needsAccountName) {
        startSingleKeyAccount()
      }
      setCreationType('importWif')
      setScriptVersion(importScript)
      setExternalDescriptor(secret.externalDescriptor)
      setPrivateKey(secret.privateKey, secret.privateKeyCompressed)
      setKey(Number(keyIndex))
      const data = await accountBuilderFinish(getAccountData())
      openCreatedAccount(data)
    } catch (error) {
      discardFailedImport(error)
    }
  }

  function handleCancel() {
    clearSweepDraft()
    clearKeyState()
    router.back()
  }

  const wifError = wifInputError(wif, decoded, isEncrypted)

  return (
    <SSMainLayout>
      <SSScreenCaptureGuard />
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{name || t('account.import.wif.title')}</SSText>
          )
        }}
      />
      <ScrollView>
        <SSVStack gap="lg">
          <SSFormLayout>
            {needsAccountName ? (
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
            ) : null}
            <SSFormLayout.Item>
              <SSFormLayout.Label label={t('account.import.wif.title')} />
              <SSTextInput
                value={wif}
                onChangeText={applyWifValue}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                status={wifError ? 'invalid' : undefined}
                error={wifError}
              />
              <SSButton
                label={t('account.import.wif.scanQr')}
                variant="outline"
                onPress={() => setCameraVisible(true)}
              />
            </SSFormLayout.Item>
            {isEncrypted ? (
              <SSBip38Unlock
                key={wif}
                encryptedKey={wif}
                network={network}
                onUnlock={handleBip38Unlocked}
              />
            ) : null}
            <SSFormLayout.Item>
              <SSFormLayout.Label label={t('account.script')} />
              <SSButton
                label={`${t(
                  `script.${importScript.toLowerCase()}.name`
                )} (${importScript})`}
                withSelect
                onPress={() => setScriptVersionModalVisible(true)}
              />
            </SSFormLayout.Item>
          </SSFormLayout>
          {decoded.ok ? (
            <SSText color="muted" center>
              {t('account.import.wif.singleAddress')}
            </SSText>
          ) : null}
          {decoded.ok && !decoded.compressed ? (
            <SSText color="muted" center>
              {t('account.import.wif.script.uncompressed')}
            </SSText>
          ) : null}
          <SSVStack gap="sm">
            <SSButton
              label={t('account.import.wif.title')}
              variant="secondary"
              loading={loading}
              disabled={!canImport}
              onPress={handleImport}
            />
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={handleCancel}
            />
          </SSVStack>
        </SSVStack>
      </ScrollView>
      <SSCameraModal
        visible={cameraVisible}
        onClose={() => setCameraVisible(false)}
        onContentScanned={handleQrScanned}
        context="bitcoin"
      />
      <SSScriptVersionModal
        key={importScript}
        visible={scriptVersionModalVisible}
        scriptVersion={importScript}
        disabledScripts={limits.map((limit) => ({
          reason: wifScriptReason(limit.reason),
          script: limit.script
        }))}
        onSelect={handleSelectScript}
        onCancel={() => setScriptVersionModalVisible(false)}
      />
    </SSMainLayout>
  )
}
