import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import { Share, StyleSheet } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { clearNetworkLog } from '@/api/networkLog/recorder'
import SSIconWarning from '@/components/icons/SSIconWarning'
import SSBackupPayloadSummary from '@/components/SSBackupPayloadSummary'
import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSDeveloperRoute from '@/components/SSDeveloperRoute'
import SSModal from '@/components/SSModal'
import SSPinAuth from '@/components/SSPinAuth'
import SSSecretTextInput from '@/components/SSSecretTextInput'
import SSSeparator from '@/components/SSSeparator'
import SSText from '@/components/SSText'
import { APP_VERSION, BUILD_NUMBER } from '@/constants/version'
import { getAccountLockedData } from '@/db/queries/accounts'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { getEcashMnemonic } from '@/storage/encrypted'
import { useAccountsStore } from '@/store/accounts'
import { useAuthStore } from '@/store/auth'
import { useBlockchainStore } from '@/store/blockchain'
import { useDevConsoleStore } from '@/store/devConsole'
import { useEcashStore } from '@/store/ecash'
import { useLightningStore } from '@/store/lightning'
import { useNostrStore } from '@/store/nostr'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { useSettingsStore } from '@/store/settings'
import { useWalletsStore } from '@/store/wallets'
import { Colors, Typography } from '@/styles'
import type { Account } from '@/types/models/Account'
import { readRawAccountSecrets } from '@/utils/accountPassword'
import { collectArkBackup } from '@/utils/arkBackup'
import { encryptBackup } from '@/utils/backupEncryption'
import { getBackupFilename } from '@/utils/backupFilename'
import {
  isValidBackupPassphrase,
  MIN_BACKUP_PASSPHRASE_LENGTH
} from '@/utils/backupPassphrase'
import { collectBlockchainBackup } from '@/utils/blockchainBackup'
import { decryptAccountKeySecretUsingPin } from '@/utils/decryption'
import {
  isDevConsoleAvailable,
  toggleDevConsoleEnabled
} from '@/utils/devConsole'
import { resetToFreshInstall } from '@/utils/factoryReset'
import { saveFile } from '@/utils/filesystem'
import { backupKeySecretFields } from '@/utils/keyBackup'
import { resetInstance as resetNostrSync } from '@/utils/nostrSyncService'
import { getPin } from '@/utils/pin'

const PIN_ACTION_MAX_TRIES = 3

type PinAction = 'backup' | 'clearStorage' | 'deleteAccounts'

type DeveloperConfirmSheet =
  | { kind: 'confirmDelete' }
  | { kind: 'confirmClear' }

type DeveloperSheet =
  | { kind: 'none' }
  | DeveloperConfirmSheet
  | { kind: 'pin'; action: PinAction; returnTo: DeveloperSheet }
  | { kind: 'backupPreview'; payload: string; returnTo: DeveloperSheet }

type BackupExportTarget = 'share' | 'file'

/** The sheet to show once the PIN or backup flow started from `sheet` ends. */
function getReturnSheet(sheet: DeveloperSheet): DeveloperSheet {
  if (sheet.kind === 'pin' || sheet.kind === 'backupPreview') {
    return sheet.returnTo
  }
  return sheet
}

function DeveloperScreen() {
  const devConsoleAvailable = isDevConsoleAvailable()
  const devConsoleEnabled = useDevConsoleStore((state) => state.enabled)
  const router = useRouter()
  const accounts = useAccountsStore((state) => state.accounts)
  const deleteAccounts = useAccountsStore((state) => state.deleteAccounts)
  const deleteWallets = useWalletsStore((state) => state.deleteWallets)
  const [skipPin, setSkipPin, enableDevSkipPin] = useAuthStore(
    useShallow((state) => [
      state.skipPin,
      state.setSkipPin,
      state.enableDevSkipPin
    ])
  )
  const [
    currencyUnit,
    useZeroPadding,
    mnemonicWordList,
    setDeveloperModeEnabled
  ] = useSettingsStore(
    useShallow((s) => [
      s.currencyUnit,
      s.useZeroPadding,
      s.mnemonicWordList,
      s.setDeveloperModeEnabled
    ])
  )

  // One sheet at a time: the PIN and backup flows replace a confirm sheet and
  // hand back to it, instead of stacking a second native modal on top.
  const [sheet, setSheet] = useState<DeveloperSheet>({ kind: 'none' })
  const [isErasing, setIsErasing] = useState(false)
  const [isResetUnfinished, setIsResetUnfinished] = useState(false)
  const [backupPassphrase, setBackupPassphrase] = useState('')
  const [encryptingBackupFor, setEncryptingBackupFor] =
    useState<BackupExportTarget | null>(null)
  const backupPreviewPayload =
    sheet.kind === 'backupPreview' ? sheet.payload : null
  const returnTo = getReturnSheet(sheet)

  function closeBackupPreview() {
    setSheet(returnTo)
    setBackupPassphrase('')
  }

  async function buildBackupWithSeeds(): Promise<string> {
    const pin = await getPin()
    const keysWithSeeds = async (account: Account) => {
      const result = []
      for (const key of account.keys) {
        const base = {
          creationType: key.creationType,
          derivationPath: key.derivationPath,
          fingerprint: key.fingerprint,
          index: key.index,
          mnemonicWordCount: key.mnemonicWordCount,
          mnemonicWordList: key.mnemonicWordList,
          name: key.name,
          scriptVersion: key.scriptVersion
        }
        const secret = await decryptAccountKeySecretUsingPin(
          account.id,
          key.index,
          pin
        ).catch(() => null)
        // A key without its data would make the whole file unrestorable.
        if (!secret) {
          throw new Error(
            t('settings.developer.backupKeyUnreadable', { name: account.name })
          )
        }
        result.push({ ...base, ...backupKeySecretFields(secret) })
      }
      return result
    }

    const accountsWithSeeds = await Promise.all(
      accounts.map(async (account) => {
        if (account.passwordProtected) {
          const rawSecrets = await readRawAccountSecrets(account)
          const lockedData = getAccountLockedData(account.id)
          return {
            id: account.id,
            keys: rawSecrets.map((secret, index) => ({
              index,
              ...backupKeySecretFields(secret)
            })),
            ...(lockedData && { lockedData }),
            name: account.name,
            network: account.network,
            policyType: 'singlesig' as const
          }
        }
        return {
          birthdayDate: account.birthdayDate,
          excludedUtxoOutpoints: account.excludedUtxoOutpoints ?? [],
          id: account.id,
          keys: await keysWithSeeds(account),
          keysRequired: account.keysRequired,
          // branta_payees stay on the device. The payee name is already in
          // labels when that setting is on.
          labels: account.labels,
          name: account.name,
          network: account.network,
          nostr: account.nostr,
          policyType: account.policyType,
          rpcLastBlockHash: account.rpcLastBlockHash,
          summary: account.summary
        }
      })
    )

    const nostrState = useNostrStore.getState()
    const ecashState = useEcashStore.getState()
    const ecashMnemonics = Object.fromEntries(
      await Promise.all(
        ecashState.accounts.map(async (account) => [
          account.id,
          await getEcashMnemonic(account.id)
        ])
      )
    )
    const arkState = await collectArkBackup()
    const lightningState = useLightningStore.getState()
    const nostrIdentityState = useNostrIdentityStore.getState()
    const blockchainState = useBlockchainStore.getState()

    const backupData = {
      accounts: accountsWithSeeds,
      appVersion: APP_VERSION,
      ark: arkState,
      buildNumber: BUILD_NUMBER,
      ecash: {
        accounts: ecashState.accounts,
        activeAccountId: ecashState.activeAccountId,
        counters: ecashState.counters,
        mints: ecashState.mints,
        mnemonics: ecashMnemonics,
        proofs: ecashState.proofs,
        quotes: ecashState.quotes,
        transactions: ecashState.transactions
      },
      exportedAt: new Date().toISOString(),
      lightning: {
        channels: lightningState.status.channels ?? [],
        config: lightningState.config,
        isConnected: lightningState.status.isConnected,
        lastSync: lightningState.status.lastSync ?? null,
        nodeInfo: lightningState.status.nodeInfo ?? null
      },
      lnd: lightningState.config,
      nostr: {
        members: nostrState.members,
        profiles: nostrState.profiles,
        trustedDevices: nostrState.trustedDevices
      },
      nostrIdentities: {
        activeIdentityNpub: nostrIdentityState.activeIdentityNpub,
        identities: nostrIdentityState.identities,
        relays: nostrIdentityState.relays
      },
      serverSettings: await collectBlockchainBackup(blockchainState),
      settings: { currencyUnit, mnemonicWordList, useZeroPadding },
      // 2: a password-protected key carries its sealed secret as
      // `lockedSecret` instead of seed words. Older apps refuse such a key.
      version: 2
    }

    return JSON.stringify(backupData)
  }

  function showBackupError(error: unknown) {
    const message = error instanceof Error ? error.message : undefined
    toast.error(
      message
        ? `${t('settings.developer.backupError')}: ${message}`
        : t('settings.developer.backupError')
    )
  }

  async function openBackupPreview() {
    try {
      const payload = await buildBackupWithSeeds()
      setSheet({ kind: 'backupPreview', payload, returnTo })
    } catch (error) {
      setSheet(returnTo)
      showBackupError(error)
    }
  }

  async function runPinAction(action: PinAction) {
    if (action === 'backup') {
      await openBackupPreview()
      return
    }
    setIsErasing(true)
    await (action === 'clearStorage' ? clearStorage() : deleteBitcoinAccounts())
    setIsErasing(false)
  }

  // The backup decrypts every seed and the other two erase them, so they ask
  // for the PIN like seed export. The dev-only skip-PIN mode has no PIN the
  // user knows.
  async function requestPinAction(action: PinAction) {
    // A failed reset may have erased part of the PIN already, which would make
    // the PIN check of its retry fail forever.
    const isRetryingReset = action === 'clearStorage' && isResetUnfinished
    if (skipPin || isRetryingReset) {
      await runPinAction(action)
      return
    }
    setSheet({ action, kind: 'pin', returnTo })
  }

  function handleBackupData() {
    void requestPinAction('backup')
  }

  function handleDeleteAccounts() {
    void requestPinAction('deleteAccounts')
  }

  function handleClearStorage() {
    void requestPinAction('clearStorage')
  }

  function handleClosePin() {
    setSheet(returnTo)
  }

  function showBackupPassphraseError() {
    toast.error(
      t('settings.developer.backupPassphraseRequirements', {
        min: MIN_BACKUP_PASSPHRASE_LENGTH
      })
    )
  }

  function encryptBackupPreview(payload: string, target: BackupExportTarget) {
    setEncryptingBackupFor(target)
    return encryptBackup(payload, backupPassphrase).finally(() =>
      setEncryptingBackupFor(null)
    )
  }

  async function handleEncryptAndShare() {
    if (!backupPreviewPayload) {
      return
    }
    if (!isValidBackupPassphrase(backupPassphrase)) {
      showBackupPassphraseError()
      return
    }
    try {
      const encryptedPayload = await encryptBackupPreview(
        backupPreviewPayload,
        'share'
      )
      const result = await Share.share({
        message: encryptedPayload,
        title: getBackupFilename(APP_VERSION)
      })
      if (result.action === Share.sharedAction) {
        toast.success(t('settings.developer.backupSuccess'))
        closeBackupPreview()
      }
    } catch {
      toast.error(t('settings.developer.backupError'))
    }
  }

  async function handleEncryptAndSaveFile() {
    if (!backupPreviewPayload) {
      return
    }
    if (!isValidBackupPassphrase(backupPassphrase)) {
      showBackupPassphraseError()
      return
    }
    const filename = getBackupFilename(APP_VERSION)
    try {
      const encryptedPayload = await encryptBackupPreview(
        backupPreviewPayload,
        'file'
      )
      const didSave = await saveFile({
        fileContent: encryptedPayload,
        filename,
        mimeType: 'application/json'
      })
      if (!didSave) {
        return
      }
      toast.success(t('settings.developer.backupSuccess'))
      closeBackupPreview()
    } catch (error) {
      showBackupError(error)
    }
  }

  async function deleteBitcoinAccounts() {
    try {
      await resetNostrSync()
      useNostrStore.getState().clearAllNostrState()
      await deleteAccounts()
      deleteWallets()
      setSheet({ kind: 'none' })
      toast.success(t('settings.developer.accountsDeleted'))
    } catch (error) {
      setSheet(returnTo)
      const message = error instanceof Error ? error.message : String(error)
      toast.error(`${t('settings.developer.deleteAccountsFailed')}: ${message}`)
    }
  }

  async function clearStorage() {
    try {
      await resetToFreshInstall()

      // Again, for requests that were made while the reset ran.
      const isNetworkLogCleared = clearNetworkLog()
      setSheet({ kind: 'none' })
      if (!isNetworkLogCleared) {
        toast.error(t('settings.developer.network.clearFailed'))
        return
      }
      toast.success(t('settings.developer.storageCleared'))
    } catch (error) {
      setIsResetUnfinished(true)
      setSheet(returnTo)
      const message = error instanceof Error ? error.message : String(error)
      toast.error(`${t('settings.developer.storageClearFailed')}: ${message}`)
    }
  }

  function handleHideDeveloperSettings() {
    setDeveloperModeEnabled(false)
    toast(t('settings.developer.modeDisabled'))
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => (
            <SSText uppercase>{t('settings.developer.title')}</SSText>
          )
        }}
      />
      <SSMainLayout>
        <SSScrollView>
          <SSVStack gap="lg">
            <SSVStack>
              <SSButton
                label={t('settings.developer.backupData')}
                onPress={handleBackupData}
                variant="secondary"
              />
              <SSButton
                label={t('settings.developer.recoverData')}
                onPress={() => router.navigate('/settings/developerRecover')}
                variant="secondary"
              />
            </SSVStack>
            <SSSeparator color="gradient" />
            <SSVStack>
              <SSButton
                label={t('settings.developer.deleteAccounts')}
                onPress={() => setSheet({ kind: 'confirmDelete' })}
              />
              <SSButton
                label={t('settings.developer.clearStorage')}
                onPress={() => setSheet({ kind: 'confirmClear' })}
              />
            </SSVStack>
            {devConsoleAvailable ? (
              <>
                <SSSeparator color="gradient" />
                <SSVStack gap="xs">
                  <SSCheckbox
                    label={t('settings.developer.devConsole')}
                    selected={devConsoleEnabled}
                    onPress={toggleDevConsoleEnabled}
                  />
                  <SSText color="muted" size="sm">
                    {t('settings.developer.devConsoleDescription')}
                  </SSText>
                </SSVStack>
              </>
            ) : null}
            {__DEV__ ? (
              <>
                <SSSeparator color="gradient" />
                <SSVStack>
                  <SSCheckbox
                    label={t('settings.developer.skipPin')}
                    selected={skipPin}
                    onPress={() => {
                      if (skipPin) {
                        setSkipPin(false)
                        return
                      }
                      void enableDevSkipPin()
                    }}
                  />
                </SSVStack>
              </>
            ) : null}
            <SSSeparator color="gradient" />
            <SSVStack>
              <SSButton
                label={t('settings.developer.diagnosis.title')}
                onPress={() => router.navigate('/settings/developerDiagnosis')}
                variant="outline"
              />
              <SSButton
                label={t('settings.developer.network.title')}
                onPress={() => router.navigate('/settings/developerNetwork')}
                variant="outline"
              />
              <SSButton
                label={t('settings.developer.nfc.title')}
                onPress={() => router.navigate('/settings/developerNfc')}
                variant="outline"
              />
              <SSButton
                label={t('settings.developer.nfcInspector.title')}
                onPress={() =>
                  router.navigate('/settings/developerNfcInspector')
                }
                variant="outline"
              />
              <SSButton
                label={t('settings.developer.qr.title')}
                onPress={() => router.navigate('/settings/developerQr')}
                variant="outline"
              />
              {devConsoleAvailable ? (
                <SSButton
                  label={t('settings.developer.design')}
                  onPress={() => router.navigate('/settings/design')}
                  variant="outline"
                />
              ) : null}
            </SSVStack>
            {devConsoleAvailable ? null : (
              <>
                <SSSeparator color="gradient" />
                <SSVStack>
                  <SSButton
                    label={t('settings.developer.hideDeveloperSettings')}
                    onPress={handleHideDeveloperSettings}
                    variant="ghost"
                  />
                </SSVStack>
              </>
            )}
          </SSVStack>
        </SSScrollView>
      </SSMainLayout>
      <SSModal
        visible={sheet.kind === 'confirmDelete'}
        dismissible={!isErasing}
        showLabel={!isErasing}
        onClose={() => setSheet({ kind: 'none' })}
        label={t('common.cancel')}
        closeButtonVariant="ghost"
        fullOpacity
      >
        <SSVStack gap="lg" style={{ paddingVertical: 8 }}>
          <SSVStack gap="xs" style={{ alignItems: 'center' }}>
            <SSIconWarning
              height={20}
              width={20}
              fill="transparent"
              stroke={Colors.gray[400]}
            />
            <SSText center color="muted">
              {t('settings.developer.deleteAccountsWarning')}
            </SSText>
          </SSVStack>
          <SSVStack gap="sm">
            <SSButton
              label={t('settings.developer.backupData')}
              onPress={handleBackupData}
              variant="secondary"
            />
            <SSButton
              label={t('settings.developer.deleteAccountsConfirm')}
              onPress={handleDeleteAccounts}
              variant="danger"
            />
          </SSVStack>
        </SSVStack>
      </SSModal>
      <SSModal
        visible={sheet.kind === 'confirmClear'}
        dismissible={!isErasing}
        showLabel={!isErasing}
        onClose={() => setSheet({ kind: 'none' })}
        label={t('common.cancel')}
        closeButtonVariant="ghost"
        fullOpacity
      >
        <SSVStack gap="lg" style={{ paddingVertical: 8 }}>
          <SSVStack gap="xs" style={{ alignItems: 'center' }}>
            <SSIconWarning
              height={20}
              width={20}
              fill="transparent"
              stroke={Colors.gray[400]}
            />
            <SSText center color="muted">
              {t('settings.developer.clearStorageWarning')}
            </SSText>
          </SSVStack>
          <SSVStack gap="sm">
            <SSButton
              label={t('settings.developer.backupData')}
              onPress={handleBackupData}
              variant="secondary"
            />
            <SSButton
              label={t('settings.developer.clearStorageConfirm')}
              onPress={handleClearStorage}
              variant="danger"
            />
          </SSVStack>
        </SSVStack>
      </SSModal>
      <SSModal
        visible={sheet.kind === 'pin'}
        dismissible={!isErasing}
        fullOpacity
        showLabel={!isErasing}
        onClose={handleClosePin}
      >
        {sheet.kind === 'pin' && (
          <SSPinAuth
            passwordTitle={t('account.enter.password')}
            title={t('account.enter.pin')}
            onSuccess={() => runPinAction(sheet.action)}
            onTriesOver={handleClosePin}
            maxTries={PIN_ACTION_MAX_TRIES}
          />
        )}
      </SSModal>
      <SSModal
        visible={sheet.kind === 'backupPreview'}
        onClose={closeBackupPreview}
        label={t('common.cancel')}
        closeButtonVariant="ghost"
        fullOpacity
      >
        <SSScrollView
          style={styles.backupPreviewScroll}
          contentContainerStyle={styles.backupPreviewScrollContent}
        >
          <SSVStack gap="md" widthFull>
            <SSText center size="lg" uppercase>
              {t('settings.developer.backupModalTitle')}
            </SSText>
            <SSText center color="muted" size="sm">
              {t('settings.developer.backupPreviewWarning')}
            </SSText>
            {backupPreviewPayload ? (
              <SSBackupPayloadSummary payload={backupPreviewPayload} />
            ) : null}
            <SSVStack gap="xs" widthFull>
              <SSText color="muted" size="sm">
                {t('settings.developer.backupPassphraseLabel')}
              </SSText>
              <SSSecretTextInput
                placeholder={t(
                  'settings.developer.backupPassphrasePlaceholder'
                )}
                placeholderTextColor={Colors.gray[400]}
                style={styles.passphraseInput}
                value={backupPassphrase}
                onChangeText={setBackupPassphrase}
              />
              <SSText color="muted" size="xs">
                {t('settings.developer.backupPassphraseAllowed')}
              </SSText>
            </SSVStack>
            <SSText color="muted" size="xs">
              {t('settings.developer.backupEncryptionNote')}
            </SSText>
            <SSVStack gap="sm" widthFull>
              <SSButton
                label={t('settings.developer.backupEncryptSaveFile')}
                onPress={handleEncryptAndSaveFile}
                loading={encryptingBackupFor === 'file'}
                disabled={encryptingBackupFor === 'share'}
                variant="secondary"
              />
              <SSButton
                label={t('settings.developer.backupEncryptShare')}
                onPress={handleEncryptAndShare}
                loading={encryptingBackupFor === 'share'}
                disabled={encryptingBackupFor === 'file'}
                variant="default"
              />
            </SSVStack>
          </SSVStack>
        </SSScrollView>
      </SSModal>
    </>
  )
}

export default function Developer() {
  return (
    <SSDeveloperRoute>
      <DeveloperScreen />
    </SSDeveloperRoute>
  )
}

const styles = StyleSheet.create({
  backupPreviewScroll: {
    alignSelf: 'stretch',
    flex: 1,
    width: '100%'
  },
  backupPreviewScrollContent: {
    flexGrow: 1,
    paddingVertical: 8
  },
  passphraseInput: {
    alignSelf: 'stretch',
    borderColor: Colors.gray[500],
    borderRadius: 4,
    borderWidth: 1,
    color: Colors.gray['200'],
    fontFamily: Typography.geistRegular,
    padding: 12,
    width: '100%'
  }
})
