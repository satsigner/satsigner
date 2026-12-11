import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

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
import type { ScriptVersionType } from '@/types/models/Script'
import type { WifDecodeResult, WifScriptLimitReason } from '@/types/models/Wif'
import type { ImportWifSearchParams } from '@/types/navigation/searchParams'
import { getNextDisplayIndex } from '@/utils/account'
import { decryptBip38, isBip38 } from '@/utils/bip38'
import type { DetectedContent } from '@/utils/contentDetector'
import {
  decodeWif,
  encodeWif,
  scriptVersionForWifImport,
  wifImportSecret,
  wifScriptLimits
} from '@/utils/wif'

function wifFieldError(
  text: string,
  result: WifDecodeResult,
  isEncrypted: boolean
) {
  if (!text.trim() || result.ok || isEncrypted) {
    return
  }
  if (result.reason === 'network') {
    return t('account.import.wif.networkMismatch')
  }
  return t('account.import.wif.invalid')
}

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
  const [bip38Passphrase, setBip38Passphrase] = useState('')
  const [bip38Error, setBip38Error] = useState('')
  const [decrypting, setDecrypting] = useState(false)
  const [cameraVisible, setCameraVisible] = useState(false)
  const [scriptVersionModalVisible, setScriptVersionModalVisible] =
    useState(false)

  const needsAccountName = !name
  const {
    accountName,
    localAccountName,
    isValidName,
    isPseudoDuplicatedName,
    handleSetAccountName
  } = useAccountNameValidation({ name, network })

  const isEncrypted = isBip38(wif)
  const decoded = decodeWif(wif, network)
  const limits = decoded.ok ? wifScriptLimits(decoded.compressed) : []
  const importScript = decoded.ok
    ? scriptVersionForWifImport(scriptVersion, decoded.compressed)
    : scriptVersion

  function applyWifValue(text: string) {
    setWif(text)
    setBip38Error('')
    const next = decodeWif(text, network)
    if (!next.ok) {
      return
    }
    const allowed = scriptVersionForWifImport(scriptVersion, next.compressed)
    if (allowed !== scriptVersion) {
      setScriptVersion(allowed)
    }
  }

  async function handleUnlockBip38() {
    if (!isEncrypted || !bip38Passphrase) {
      return
    }
    setDecrypting(true)
    setBip38Error('')
    const result = await decryptBip38(wif, bip38Passphrase)
    setDecrypting(false)
    if (!result.ok) {
      setBip38Error(
        result.reason === 'wrongPassphrase'
          ? t('account.import.wif.bip38WrongPassphrase')
          : t('account.import.wif.invalid')
      )
      return
    }
    const decryptedWif = encodeWif(
      result.privateKeyHex,
      network,
      result.compressed
    )
    if (!decryptedWif) {
      setBip38Error(t('account.import.wif.invalid'))
      return
    }
    setBip38Passphrase('')
    applyWifValue(decryptedWif)
  }

  function handleQrScanned(content: DetectedContent) {
    setCameraVisible(false)
    if (content.type === 'bitcoin_wif' || content.type === 'bitcoin_bip38') {
      applyWifValue(content.cleaned)
      return
    }
    toast.error(t('account.import.wif.invalid'))
  }

  function handleSelectScript(next: ScriptVersionType) {
    setScriptVersion(next)
    setScriptVersionModalVisible(false)
  }

  function discardFailedImport() {
    clearKeyState()
    resetKey(Number(keyIndex))
    toast.error(t('account.import.error.generic'))
  }

  function openCreatedAccount(
    data: Awaited<ReturnType<typeof accountBuilderFinish>>
  ) {
    if (!data || !data.wallet) {
      discardFailedImport()
      return
    }
    clearSweepDraft()
    router.navigate(
      `/signer/bitcoin/account/add/created/${data.accountWithEncryptedSecret.id}`
    )
    setTimeout(clearAccount, 1500)
  }

  async function handleImport() {
    if (!decoded.ok) {
      return
    }
    if (
      needsAccountName &&
      (localAccountName === '' || isValidName !== 'valid')
    ) {
      return
    }
    const secret = wifImportSecret(decoded, importScript)
    if (!secret) {
      toast.error(t('account.import.wif.invalid'))
      return
    }

    if (needsAccountName) {
      setAccountName(accountName)
      setPolicyType('singlesig')
      setKeyCount(1)
      setKeysRequired(1)
      setDisplayIndex(getNextDisplayIndex(accounts))
      setNetwork(network)
    }
    setCreationType('importWif')
    setScriptVersion(importScript)
    setExternalDescriptor(secret.externalDescriptor)
    setPrivateKey(secret.privateKey, secret.privateKeyCompressed)
    setKey(Number(keyIndex))

    try {
      const account = getAccountData()
      const data = await accountBuilderFinish(account)
      openCreatedAccount(data)
    } catch {
      discardFailedImport()
    }
  }

  function handleCancel() {
    clearSweepDraft()
    clearKeyState()
    router.back()
  }

  const wifError = wifFieldError(wif, decoded, isEncrypted)
  const canImport =
    decoded.ok &&
    (!needsAccountName || (localAccountName !== '' && isValidName === 'valid'))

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
              <SSFormLayout.Item>
                <SSFormLayout.Label
                  label={t('account.import.wif.bip38Passphrase')}
                />
                <SSText color="muted" size="sm">
                  {t('account.import.wif.bip38Detected')}
                </SSText>
                <SSTextInput
                  value={bip38Passphrase}
                  onChangeText={(text) => {
                    setBip38Passphrase(text)
                    setBip38Error('')
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  status={bip38Error ? 'invalid' : undefined}
                  error={bip38Error}
                />
                <SSButton
                  label={
                    decrypting
                      ? t('account.import.wif.bip38Unlocking')
                      : t('account.import.wif.bip38Unlock')
                  }
                  variant="secondary"
                  loading={decrypting}
                  disabled={!bip38Passphrase || decrypting}
                  onPress={handleUnlockBip38}
                />
              </SSFormLayout.Item>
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
