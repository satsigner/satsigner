import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { deleteWalletDb } from '@/api/bdk'
import {
  SSIconChevronRight,
  SSIconCircle,
  SSIconEyeOn,
  SSIconSettings
} from '@/components/icons'
import SSAccountPasswordPrompt from '@/components/SSAccountPasswordPrompt'
import SSButton from '@/components/SSButton'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSIconButton from '@/components/SSIconButton'
import SSModal from '@/components/SSModal'
import SSMultisigKeyControl from '@/components/SSMultisigKeyControl'
import SSPinAuth from '@/components/SSPinAuth'
import SSPressable from '@/components/SSPressable'
import SSScreenCaptureGuard from '@/components/SSScreenCaptureGuard'
import SSSeedQR from '@/components/SSSeedQR'
import SSSignatureRequiredDisplay from '@/components/SSSignatureRequiredDisplay'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import {
  HEADER_CHROME_EDGE_NUDGE,
  HEADER_CHROME_HIT_BOX,
  HEADER_CHROME_SETTINGS_ICON_SIZE
} from '@/constants/headerChrome'
import { SUPERSEDED_SYNC_WAIT_TIMEOUT_MS } from '@/constants/sync'
import useAccountNameValidation from '@/hooks/useAccountNameValidation'
import { useAccountPasswordPrompt } from '@/hooks/useAccountPasswordPrompt'
import { useDecryptedKeys } from '@/hooks/useDecryptedKeys'
import SSFormLayout from '@/layouts/SSFormLayout'
import SSHStack from '@/layouts/SSHStack'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { useWalletsStore } from '@/store/wallets'
import { Colors } from '@/styles'
import type { Account } from '@/types/models/Account'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import {
  clearAccountChainData,
  getAccountFingerprint,
  getAccountLabelCounts
} from '@/utils/account'
import { canHaveAccountPassword } from '@/utils/accountPasswordEligibility'
import { resolveKeySecret } from '@/utils/accountSigning'
import type { SecretsRequest } from '@/utils/accountSigning'
import {
  cancelAccountSync,
  waitForAccountSyncWork
} from '@/utils/accountSyncRuns'
import { isElectrumDerivationPath } from '@/utils/bip39'
import { formatAccountCreationDate } from '@/utils/date'
import { deleteBitcoinAccount } from '@/utils/deleteBitcoinAccount'
import { formatDate } from '@/utils/format'
import { multisigKeyImportHandlers } from '@/utils/multisigKeyNavigation'
import { getScriptVersionDisplayName } from '@/utils/scripts'

/** Null when the password prompt is cancelled. */
async function resolveFirstKeyMnemonic(
  account: Account,
  requestSecrets: SecretsRequest
) {
  const secret = await resolveKeySecret({
    account,
    keyIndex: 0,
    reason: t('accountPassword.reason.export'),
    requestSecrets
  })
  if (!secret) {
    return null
  }
  return secret.mnemonic || ''
}

// Long enough for the PIN sheet to close before the screen goes away.
const ACCOUNT_DELETE_DELAY_MS = 500

type AccountSettingsSheet =
  | { kind: 'none' }
  | { kind: 'confirmDelete' }
  | { kind: 'confirmRescan' }
  | { kind: 'pin'; reason: 'mnemonic' | 'deletion' }
  | { kind: 'mnemonic'; mnemonic: string }
  | { kind: 'seedQR'; mnemonic: string }
  | { kind: 'deleting' }
  | { kind: 'rescanning' }

export default function AccountSettings() {
  const { id: currentAccountId } = useLocalSearchParams<AccountSearchParams>()
  const insets = useSafeAreaInsets()

  const [accounts, updateAccount, updateAccountName] = useAccountsStore(
    useShallow((state) => [
      state.accounts,
      state.updateAccount,
      state.updateAccountName
    ])
  )
  const account = accounts.find((_account) => _account.id === currentAccountId)
  const [removeAccountWallet, dbPaths] = useWalletsStore(
    useShallow((state) => [state.removeAccountWallet, state.dbPaths])
  )

  const scriptVersion = account?.keys[0]?.scriptVersion || 'P2WPKH'
  const decryptedKeys = useDecryptedKeys(account)
  const passwordPrompt = useAccountPasswordPrompt()
  // One sheet at a time. The seed only lives inside the sheets that show it,
  // so closing them drops it from memory.
  const [sheet, setSheet] = useState<AccountSettingsSheet>({ kind: 'none' })
  const shownMnemonic =
    sheet.kind === 'mnemonic' || sheet.kind === 'seedQR' ? sheet.mnemonic : ''
  const showsSeed =
    sheet.kind === 'mnemonic' ||
    sheet.kind === 'seedQR' ||
    (sheet.kind === 'pin' && sheet.reason === 'mnemonic')

  const {
    accountName,
    localAccountName,
    isValidName,
    isPseudoDuplicatedName,
    handleSetAccountName
  } = useAccountNameValidation({
    name: account?.name,
    network: account?.network
  })

  function getPolicyTypeButtonLabel() {
    switch (account?.policyType) {
      case 'singlesig': {
        return t('account.policy.singleSignature.title')
      }
      case 'multisig': {
        return t('account.policy.multiSignature.title')
      }
      case 'watchonly': {
        return t('account.policy.watchOnly.title')
      }
      default: {
        return ''
      }
    }
  }

  function handleOnViewMnemonic() {
    setSheet({ kind: 'pin', reason: 'mnemonic' })
  }

  function handleConfirmWalletDeletionWithPin() {
    setSheet({ kind: 'pin', reason: 'deletion' })
  }

  function closeSheet() {
    setSheet({ kind: 'none' })
  }

  async function handleSuccessPin() {
    if (sheet.kind !== 'pin') {
      return
    }
    if (sheet.reason === 'deletion') {
      setSheet({ kind: 'deleting' })
      setTimeout(() => {
        void deleteThisAccount()
      }, ACCOUNT_DELETE_DELAY_MS)
      return
    }
    closeSheet()
    const mnemonic = await decryptMnemonic()
    if (mnemonic) {
      setSheet({ kind: 'mnemonic', mnemonic })
    }
  }

  function saveChanges() {
    updateAccountName(currentAccountId, accountName)
    router.replace(`/signer/bitcoin/account/${currentAccountId}/`)
  }

  async function deleteThisAccount() {
    await deleteBitcoinAccount(currentAccountId)
    router.replace('/signer/bitcoin/accountList')
  }

  async function handleRescan() {
    if (sheet.kind !== 'confirmRescan') {
      return
    }
    setSheet({ kind: 'rescanning' })
    if (!account || !currentAccountId) {
      return
    }
    // A sync still writing to the wallet database would put the old history
    // back over the reset, so stop it and wait for it to let go first.
    cancelAccountSync(currentAccountId)
    const earlierSyncSettled = await waitForAccountSyncWork(
      currentAccountId,
      SUPERSEDED_SYNC_WAIT_TIMEOUT_MS
    )
    if (!earlierSyncSettled) {
      toast.error(t('account.sync.earlierSyncStuck'))
      closeSheet()
      return
    }
    const dbPath = dbPaths[currentAccountId]
    if (!dbPath) {
      // dbPath is only stored after the wallet was loaded with the new code.
      // Removing from store and letting loadWallets recreate will NOT help
      // because the SQLite file still carries the old checkpoint.
      // Ask the user to lock/unlock the app first so dbPath is available.
      toast.error(t('account.rescan.requiresReopen'))
      closeSheet()
      return
    }
    await deleteWalletDb(dbPath)
    // Wipe cached chain data and the RPC incremental checkpoint so the next
    // sync does a full history scan instead of merging with stale state.
    // Keep keys, labels, birthday, and Nostr config.
    updateAccount({
      ...clearAccountChainData(account),
      syncProgress: undefined,
      syncStatus: 'unsynced'
    })
    removeAccountWallet(currentAccountId)
    const { configs, selectedNetwork } = useBlockchainStore.getState()
    const syncsItself =
      configs[selectedNetwork].config.connectionMode === 'auto'
    toast.success(
      syncsItself
        ? t('account.rescan.success')
        : t('account.rescan.successManual')
    )
    // Goes back to the open account screen: a second copy would sync twice.
    router.dismissTo(`/signer/bitcoin/account/${currentAccountId}`)
  }

  // After the PIN, a protected account also asks for its password.
  async function decryptMnemonic() {
    if (!account) {
      return
    }

    try {
      return await resolveFirstKeyMnemonic(
        account,
        passwordPrompt.requestAccountSecrets
      )
    } catch {
      toast.error(t('account.seed.unableToDecrypt'))
      return null
    }
  }

  if (!currentAccountId || !account || !scriptVersion) {
    return <Redirect href="/" />
  }

  const labelCounts = getAccountLabelCounts(account)
  const mnemonicWordCount = account.keys[0]?.mnemonicWordCount

  return (
    <SSScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
      {showsSeed && <SSScreenCaptureGuard />}
      <Stack.Screen
        options={{
          headerRight: () => (
            <SSIconButton
              style={
                Platform.OS === 'android' && [
                  HEADER_CHROME_HIT_BOX,
                  { marginRight: -HEADER_CHROME_EDGE_NUDGE }
                ]
              }
              onPress={() => router.navigate('/settings')}
            >
              <SSIconSettings
                height={HEADER_CHROME_SETTINGS_ICON_SIZE}
                stroke={Colors.gray[200]}
                width={HEADER_CHROME_SETTINGS_ICON_SIZE}
              />
            </SSIconButton>
          ),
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
      <SSVStack gap="lg" style={styles.mainLayout}>
        <SSText center uppercase color="muted">
          {t('account.settings.title')}
        </SSText>
        <SSFormLayout>
          <SSFormLayout.Item>
            <SSFormLayout.Label label={t('account.name')} />
            <SSTextInput
              value={localAccountName}
              onChangeText={handleSetAccountName}
              status={isValidName}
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
        </SSFormLayout>
        <SSVStack gap="xs" style={styles.infoTable}>
          {account.policyType !== 'multisig' && (
            <SSHStack justifyBetween>
              <SSText color="muted">{t('account.fingerprint')}</SSText>
              <SSHStack gap="xs" style={{ alignItems: 'center' }}>
                {getAccountFingerprint(account, decryptedKeys) && (
                  <SSIconCircle
                    size={10}
                    fill={`#${getAccountFingerprint(account, decryptedKeys)?.slice(0, 6)}`}
                  />
                )}
                <SSText>
                  {getAccountFingerprint(account, decryptedKeys) || '-'}
                </SSText>
              </SSHStack>
            </SSHStack>
          )}
          <SSHStack justifyBetween>
            <SSText color="muted">{t('account.createdOn')}</SSText>
            <SSText>
              {account?.createdAt
                ? formatAccountCreationDate(account.createdAt)
                : '-'}
            </SSText>
          </SSHStack>
          {account.keys[0].creationType !== 'importAddress' && (
            <SSPressable
              onPress={() =>
                router.navigate(
                  `/signer/bitcoin/account/${currentAccountId}/settings/birthday`
                )
              }
            >
              <SSHStack justifyBetween>
                <SSText color="muted">{t('account.birthdayDate.label')}</SSText>
                <SSHStack gap="xs" style={{ alignItems: 'center' }}>
                  <SSText>
                    {account.birthdayDate
                      ? formatDate(account.birthdayDate)
                      : t('account.birthdayDate.unset')}
                  </SSText>
                  <SSIconChevronRight height={12} width={7} />
                </SSHStack>
              </SSHStack>
            </SSPressable>
          )}
          <SSHStack justifyBetween>
            <SSText color="muted">{t('account.network.title')}</SSText>
            <SSText>{account?.network || '-'}</SSText>
          </SSHStack>
          <SSHStack justifyBetween>
            <SSText color="muted">{t('account.policy.title')}</SSText>
            <SSText>{getPolicyTypeButtonLabel()}</SSText>
          </SSHStack>
          {account.policyType === 'singlesig' && (
            <SSHStack justifyBetween>
              <SSText color="muted">{t('account.script')}</SSText>
              <SSText>{getScriptVersionDisplayName(scriptVersion)}</SSText>
            </SSHStack>
          )}
          {account.policyType !== 'multisig' &&
            account.keys[0].derivationPath && (
              <SSHStack justifyBetween>
                <SSText color="muted">{t('account.derivationPath')}</SSText>
                <SSHStack gap="xs">
                  <SSText>{account.keys[0].derivationPath}</SSText>
                  {/^m(\/0[h'])?$/.test(account.keys[0].derivationPath) && (
                    <SSText style={{ color: Colors.warning }}>electrum</SSText>
                  )}
                </SSHStack>
              </SSHStack>
            )}
          <SSHStack justifyBetween>
            <SSText color="muted">{t('account.labeledTransactions')}</SSText>
            <SSHStack gap="xs">
              <SSText>{labelCounts.transactions.labeled}</SSText>
              <SSText color="muted">of</SSText>
              <SSText>{labelCounts.transactions.total}</SSText>
            </SSHStack>
          </SSHStack>
          <SSHStack justifyBetween>
            <SSText color="muted">{t('account.labeledUtxos')}</SSText>
            <SSHStack gap="xs">
              <SSText>{labelCounts.utxos.labeled}</SSText>
              <SSText color="muted">of</SSText>
              <SSText>{labelCounts.utxos.total}</SSText>
            </SSHStack>
          </SSHStack>
          <SSHStack justifyBetween>
            <SSText color="muted">{t('account.labeledAddresses')}</SSText>
            <SSHStack gap="xs">
              <SSText>{labelCounts.addresses.labeled}</SSText>
              <SSText color="muted">of</SSText>
              <SSText>{labelCounts.addresses.total}</SSText>
            </SSHStack>
          </SSHStack>
        </SSVStack>
        {account.policyType === 'multisig' && (
          <>
            <SSVStack gap="md" style={styles.multiSigContainer}>
              <SSText
                weight="light"
                style={{
                  alignSelf: 'center',
                  fontSize: 55,
                  textTransform: 'lowercase'
                }}
              >
                {account.keysRequired || 1} {t('common.of')}{' '}
                {account.keyCount || 1}
              </SSText>

              <SSSignatureRequiredDisplay
                requiredNumber={account.keysRequired || 1}
                totalNumber={account.keyCount || 1}
                collectedSignatures={[]}
              />
              <SSText center uppercase>
                {t('account.accountKeys')}
              </SSText>
            </SSVStack>
            <SSVStack gap="none" style={styles.multiSigKeyControlCOntainer}>
              {decryptedKeys.length > 0 ? (
                decryptedKeys.map((key, index) => (
                  <SSMultisigKeyControl
                    key={key.fingerprint ?? index}
                    index={index}
                    keyCount={account.keyCount}
                    keyDetails={key}
                    isSettingsMode
                    accountId={currentAccountId}
                    {...multisigKeyImportHandlers(index)}
                    onShareXpub={() =>
                      router.navigate(
                        `/signer/bitcoin/account/${currentAccountId}/settings/export/publicKey?keyIndex=${index}`
                      )
                    }
                    onShareDescriptor={() =>
                      router.navigate(
                        `/signer/bitcoin/account/${currentAccountId}/settings/export/descriptor?keyIndex=${index}`
                      )
                    }
                    onViewSeedWords={() =>
                      router.navigate(
                        `/signer/bitcoin/account/${currentAccountId}/settings/export/seedWords?keyIndex=${index}`
                      )
                    }
                  />
                ))
              ) : (
                <SSText center color="muted">
                  Loading keys...
                </SSText>
              )}
            </SSVStack>
          </>
        )}

        <SSVStack>
          <SSButton
            style={styles.button}
            label={t('account.nostrSync.sync')}
            variant="subtle"
            onPress={() =>
              router.navigate(
                `/signer/bitcoin/account/${currentAccountId}/settings/nostr`
              )
            }
          />
        </SSVStack>
        <SSVStack>
          <SSButton
            style={styles.button}
            label={t('utxoFlow.manage')}
            variant="subtle"
            onPress={() =>
              router.navigate(
                `/signer/bitcoin/account/${currentAccountId}/utxoFlow`
              )
            }
          />
        </SSVStack>
        <SSVStack>
          <SSHStack>
            <SSButton
              style={styles.button}
              label={t('account.export.labels')}
              variant="subtle"
              onPress={() =>
                router.navigate(
                  `/signer/bitcoin/account/${currentAccountId}/settings/export/labels`
                )
              }
            />
            <SSButton
              style={styles.button}
              label={t('account.import.labels')}
              variant="subtle"
              onPress={() =>
                router.navigate(
                  `/signer/bitcoin/account/${currentAccountId}/settings/import/labels`
                )
              }
            />
          </SSHStack>
        </SSVStack>
        <SSVStack>
          {account.keys[0].creationType === 'importWif' &&
            account.policyType !== 'multisig' && (
              <SSHStack>
                <SSButton
                  style={styles.button}
                  label={t('account.viewPrivateKey')}
                  variant="subtle"
                  onPress={() =>
                    router.navigate(
                      `/signer/bitcoin/account/${currentAccountId}/settings/export/seedWords?keyIndex=0`
                    )
                  }
                />
              </SSHStack>
            )}
          {(account.keys[0].creationType === 'generateMnemonic' ||
            account.keys[0].creationType === 'importMnemonic') &&
            account.policyType !== 'multisig' && (
              <SSHStack>
                <SSButton
                  style={styles.button}
                  label={t('account.viewMnemonic')}
                  variant="subtle"
                  onPress={() => handleOnViewMnemonic()}
                />
              </SSHStack>
            )}
          {canHaveAccountPassword(account) && (
            <SSHStack>
              <SSButton
                style={styles.button}
                label={
                  account.passwordProtected
                    ? t('accountPassword.settings.manage')
                    : t('accountPassword.settings.set')
                }
                variant="subtle"
                onPress={() =>
                  router.navigate(
                    `/signer/bitcoin/account/${currentAccountId}/settings/password`
                  )
                }
              />
            </SSHStack>
          )}
          <SSHStack>
            <SSButton
              style={styles.button}
              label={t('account.export.descriptors')}
              variant="subtle"
              onPress={() =>
                router.navigate(
                  `/signer/bitcoin/account/${currentAccountId}/settings/export/descriptors`
                )
              }
            />
            <SSButton
              style={styles.button}
              label={t('account.export.pubkeys')}
              variant="subtle"
              disabled={account.keys[0].creationType === 'importAddress'}
              onPress={() =>
                router.navigate(
                  `/signer/bitcoin/account/${currentAccountId}/settings/export/pubkeys`
                )
              }
            />
          </SSHStack>
        </SSVStack>

        <SSVStack style={styles.actionsContainer}>
          {account.keys[0].creationType !== 'importAddress' && (
            <SSButton
              label={t('account.rescan.title')}
              variant="subtle"
              onPress={() => setSheet({ kind: 'confirmRescan' })}
            />
          )}
          <SSButton
            label={t('account.delete.title')}
            variant="danger"
            loading={sheet.kind === 'deleting'}
            disabled={sheet.kind === 'deleting'}
            onPress={() => setSheet({ kind: 'confirmDelete' })}
          />
          <SSButton
            label={t('common.save')}
            variant="secondary"
            disabled={isValidName !== 'valid'}
            onPress={saveChanges}
          />
        </SSVStack>
      </SSVStack>
      <SSModal
        visible={sheet.kind === 'confirmRescan'}
        showLabel={false}
        onClose={closeSheet}
      >
        <SSVStack style={styles.deleteModalOuterContainer}>
          <SSText center uppercase>
            {t('account.rescan.confirm')}
          </SSText>
          <SSText center color="muted" size="sm">
            {t('account.rescan.description')}
          </SSText>
          <SSHStack style={styles.deleteModalInnerContainer}>
            <SSButton
              label={t('common.yes')}
              variant="secondary"
              onPress={handleRescan}
            />
            <SSButton
              label={t('common.no')}
              variant="ghost"
              onPress={closeSheet}
            />
          </SSHStack>
        </SSVStack>
      </SSModal>
      <SSModal
        visible={sheet.kind === 'confirmDelete'}
        showLabel={false}
        onClose={closeSheet}
      >
        <SSVStack style={styles.deleteModalOuterContainer}>
          <SSText uppercase>{t('common.areYouSure')}</SSText>
          <SSHStack style={styles.deleteModalInnerContainer}>
            <SSButton
              label={t('common.yes')}
              variant="danger"
              onPress={handleConfirmWalletDeletionWithPin}
            />
            <SSButton
              label={t('common.no')}
              variant="ghost"
              onPress={closeSheet}
            />
          </SSHStack>
        </SSVStack>
      </SSModal>
      <SSModal
        fullOpacity
        visible={sheet.kind === 'mnemonic'}
        onClose={closeSheet}
        closeButtonVariant="ghost"
        label={t('common.close')}
      >
        {shownMnemonic && (
          <View style={styles.mnemonicModalOuterContainer}>
            <ScrollView style={styles.mnemonicScroll}>
              <SSVStack gap="lg" style={styles.mnemonicModalContainer}>
                <SSText center uppercase>
                  {account.name}
                </SSText>
                <SSText center uppercase>
                  {account.keys[0].mnemonicWordCount}{' '}
                  {t('account.mnemonic.title')} (
                  {account.keys[0].mnemonicWordList?.replaceAll('_', ' ')})
                </SSText>
                <SSHStack style={{ justifyContent: 'center' }}>
                  <SSText uppercase color="muted">
                    {t('account.seed.keepInSecret')}
                  </SSText>
                </SSHStack>
                {isElectrumDerivationPath(
                  account.keys[0]?.derivationPath || ''
                ) && (
                  <View style={styles.electrumWarning}>
                    <SSText style={styles.electrumWarningText}>
                      {t('bitcoin.electrumSeedNote')}
                    </SSText>
                  </View>
                )}
                <View style={styles.mnemonicWordsContainer}>
                  {mnemonicWordCount && (
                    <View style={styles.mnemonicGrid}>
                      {Array.from({ length: 3 }).map((_, colIndex) => {
                        // Calculate rows needed based on total words
                        // For 12 words: 4 rows per column
                        // For 20 words: 7 rows per column
                        // For 22 words: 8 rows per column
                        // For 24 words: 8 rows per column
                        const totalWords = mnemonicWordCount
                        const wordsPerColumn = Math.ceil(totalWords / 3)
                        const isLastColumn = colIndex === 2
                        const wordsInThisColumn = isLastColumn
                          ? totalWords - wordsPerColumn * 2 // Handle remainder in last column
                          : wordsPerColumn

                        return (
                          <View key={colIndex} style={styles.mnemonicColumn}>
                            {Array.from({ length: wordsPerColumn }).map(
                              (_, rowIndex) => {
                                const wordIndex =
                                  colIndex * wordsPerColumn + rowIndex
                                const words = shownMnemonic.split(' ')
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
                      })}
                    </View>
                  )}
                </View>
              </SSVStack>
            </ScrollView>
            <View style={styles.copyButtonContainer}>
              <SSVStack gap="sm">
                <SSClipboardCopy text={shownMnemonic.replaceAll(',', ' ')}>
                  <SSButton
                    label={t('common.copy')}
                    style={styles.copyButton}
                    variant="outline"
                  />
                </SSClipboardCopy>
                <SSButton
                  label={t('account.seed.showQR')}
                  style={styles.copyButton}
                  variant="outline"
                  onPress={() =>
                    setSheet({ kind: 'seedQR', mnemonic: shownMnemonic })
                  }
                />
              </SSVStack>
            </View>
          </View>
        )}
        {!shownMnemonic && <SSText>{t('account.seed.unableToDecrypt')}</SSText>}
      </SSModal>
      <SSSeedQR
        mnemonic={shownMnemonic}
        mnemonicWordList={account.keys[0]?.mnemonicWordList}
        visible={sheet.kind === 'seedQR'}
        title={account.name}
        onClose={() => setSheet({ kind: 'mnemonic', mnemonic: shownMnemonic })}
      />
      <SSModal visible={sheet.kind === 'pin'} fullOpacity onClose={closeSheet}>
        {sheet.kind === 'pin' && (
          <SSPinAuth
            passwordTitle={t('account.enter.password')}
            title={t('account.enter.pin')}
            onSuccess={handleSuccessPin}
            onTriesOver={closeSheet}
            maxTries={3}
          />
        )}
      </SSModal>
      <SSAccountPasswordPrompt
        error={passwordPrompt.prompt.error}
        locked={passwordPrompt.prompt.locked}
        onCancel={passwordPrompt.cancel}
        onSubmit={passwordPrompt.submit}
        reason={passwordPrompt.prompt.reason}
        submitting={passwordPrompt.prompt.submitting}
        visible={passwordPrompt.prompt.visible}
      />
    </SSScrollView>
  )
}

const styles = StyleSheet.create({
  actionsContainer: {
    marginTop: 60
  },
  button: {
    flex: 1
  },
  copyButton: {
    borderColor: Colors.gray[700],
    borderWidth: 1,
    width: '100%'
  },
  copyButtonContainer: {
    padding: 12,
    paddingTop: 0,
    width: '100%'
  },
  deleteModalInnerContainer: {
    flexWrap: 'wrap'
  },
  deleteModalOuterContainer: {
    alignItems: 'center',
    height: '100%',
    justifyContent: 'center',
    padding: 0,
    width: '100%'
  },
  electrumWarning: {
    borderColor: Colors.warning,
    borderRadius: 5,
    borderWidth: 1,
    padding: 10
  },
  electrumWarningText: {
    color: Colors.warning
  },
  infoTable: {
    width: '100%'
  },
  mainLayout: {
    padding: 20
  },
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
  mnemonicModalContainer: {
    flex: 0,
    padding: 0,
    width: '100%'
  },
  mnemonicModalOuterContainer: {
    flex: 1,
    justifyContent: 'space-between',
    width: '100%'
  },
  mnemonicScroll: {
    flex: 1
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
  multiSigContainer: {
    paddingHorizontal: 0
  },
  multiSigKeyControlCOntainer: {
    marginBottom: 50,
    marginHorizontal: 0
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
