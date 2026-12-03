import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import type { ChatRequestInput } from '@/hooks/useChatRequestGenerator'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type {
  ChatRequestAccounts,
  ChatRequestDraftPsbt,
  ChatRequestRail
} from '@/utils/chatRequestBuilder'
import { validateChatPsbt } from '@/utils/chatRequestBuilder'
import { formatMaskedSats, formatTxId } from '@/utils/format'

const ROW_ACTIVE_OPACITY = 0.65
const MAX_NOTE_LENGTH = 500
const MAX_LABEL_LENGTH = 120

type SheetStep = 'menu' | ChatRequestRail

type SSChatRequestSheetProps = {
  visible: boolean
  accounts: ChatRequestAccounts
  peerPubkey?: string | null
  privacyMode: boolean
  submitting: boolean
  onClose: () => void
  onSubmit: (input: ChatRequestInput) => void
}

type OptionRowProps = {
  title: string
  subtitle: string
  disabled?: boolean
  onPress: () => void
}

function OptionRow({
  title,
  subtitle,
  disabled = false,
  onPress
}: OptionRowProps) {
  return (
    <SSPressable
      disabled={disabled}
      onPress={onPress}
      activeOpacity={ROW_ACTIVE_OPACITY}
      style={[styles.optionRow, disabled && styles.optionRowDisabled]}
    >
      <SSVStack gap="xxs">
        <SSText size="md" weight="medium" color={disabled ? 'muted' : 'white'}>
          {title}
        </SSText>
        <SSText size="xs" color="muted" numberOfLines={1}>
          {subtitle}
        </SSText>
      </SSVStack>
    </SSPressable>
  )
}

type SelectableAccountRowProps = {
  id: string
  name: string
  detail: string
  selected: boolean
  onSelect: (id: string) => void
}

function SelectableAccountRow({
  id,
  name,
  detail,
  selected,
  onSelect
}: SelectableAccountRowProps) {
  function handlePress() {
    onSelect(id)
  }

  return (
    <SSPressable
      onPress={handlePress}
      activeOpacity={ROW_ACTIVE_OPACITY}
      style={[styles.optionRow, selected && styles.optionRowSelected]}
    >
      <SSHStack justifyBetween style={styles.accountRowHeader}>
        <SSText size="md" weight="medium" style={styles.flexOne}>
          {name}
        </SSText>
        {selected ? (
          <SSText size="xs" uppercase style={styles.selectedTag}>
            {t('nostrIdentity.chat.request.selected')}
          </SSText>
        ) : null}
      </SSHStack>
      <SSText size="xs" color="muted" numberOfLines={1}>
        {detail}
      </SSText>
    </SSPressable>
  )
}

type DraftPsbtRowProps = {
  draft: ChatRequestDraftPsbt
  onPick: (psbtBase64: string) => void
}

function DraftPsbtRow({ draft, onPick }: DraftPsbtRowProps) {
  function handlePress() {
    onPick(draft.psbtBase64)
  }

  const subtitle = draft.isMultisig
    ? t('nostrIdentity.chat.request.psbtMultisigSummary', {
        collected: draft.collectedCount,
        required: draft.keysRequired,
        total: draft.keyCount,
        txid: formatTxId(draft.txid)
      })
    : formatTxId(draft.txid)

  return (
    <OptionRow
      title={draft.accountName}
      subtitle={subtitle}
      onPress={handlePress}
    />
  )
}

function parseAmountSats(raw: string): number {
  const cleaned = raw.replaceAll(/[^0-9]/g, '')
  if (!cleaned) {
    return 0
  }
  const parsed = Number.parseInt(cleaned, 10)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0
}

function SSChatRequestSheet({
  visible,
  accounts,
  peerPubkey,
  privacyMode,
  submitting,
  onClose,
  onSubmit
}: SSChatRequestSheetProps) {
  const [step, setStep] = useState<SheetStep>('menu')
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [selectedMintUrl, setSelectedMintUrl] = useState('')
  const [amountInput, setAmountInput] = useState('')
  const [labelInput, setLabelInput] = useState('')
  const [psbtInput, setPsbtInput] = useState('')
  const [signContentInput, setSignContentInput] = useState('')
  const [wasVisible, setWasVisible] = useState(visible)

  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (!visible) {
      setStep('menu')
      setSelectedAccountId('')
      setSelectedMintUrl('')
      setAmountInput('')
      setLabelInput('')
      setPsbtInput('')
      setSignContentInput('')
    }
  }

  function resetToMenu() {
    if (submitting) {
      return
    }
    setStep('menu')
    setAmountInput('')
    setLabelInput('')
    setPsbtInput('')
    setSignContentInput('')
  }

  function handleClose() {
    if (submitting) {
      return
    }
    onClose()
  }

  function openBitcoin() {
    setSelectedAccountId(accounts.bitcoin[0]?.id ?? '')
    setAmountInput('')
    setLabelInput('')
    setStep('bitcoin')
  }

  function openLightning() {
    setAmountInput('')
    setLabelInput('')
    setStep('lightning')
  }

  function openArk() {
    setSelectedAccountId(accounts.ark[0]?.id ?? '')
    setLabelInput('')
    setStep('ark')
  }

  function openArkLightning() {
    setSelectedAccountId(accounts.ark[0]?.id ?? '')
    setAmountInput('')
    setLabelInput('')
    setStep('arkLightning')
  }

  function openEcash() {
    const [first] = accounts.ecash
    setSelectedAccountId(first?.id ?? '')
    setSelectedMintUrl(first?.mints[0]?.url ?? '')
    setAmountInput('')
    setLabelInput('')
    setStep('ecash')
  }

  function openPsbt() {
    setPsbtInput('')
    setStep('psbt')
  }

  function openSignRequest() {
    setSignContentInput('')
    setLabelInput('')
    setStep('signRequest')
  }

  function handleSelectEcashAccount(accountId: string) {
    setSelectedAccountId(accountId)
    const matched = accounts.ecash.find((a) => a.id === accountId)
    setSelectedMintUrl(matched?.mints[0]?.url ?? '')
  }

  async function pastePsbtFromClipboard() {
    const text = await Clipboard.getStringAsync()
    if (text) {
      setPsbtInput(text.trim())
    }
  }

  function handlePastePsbt() {
    void pastePsbtFromClipboard()
  }

  function handlePickDraftPsbt(psbtBase64: string) {
    onSubmit({ kind: 'psbt', psbt: psbtBase64 })
  }

  const parsedAmount = parseAmountSats(amountInput)
  const validatedPsbt = step === 'psbt' ? validateChatPsbt(psbtInput) : null
  const selectedEcashAccount = accounts.ecash.find(
    (a) => a.id === selectedAccountId
  )

  function handleSubmitBitcoin() {
    if (!selectedAccountId) {
      return
    }
    onSubmit({
      accountId: selectedAccountId,
      amountSats: parsedAmount > 0 ? parsedAmount : undefined,
      kind: 'bitcoin',
      label: labelInput.trim() || undefined
    })
  }

  function handleSubmitLightning() {
    if (parsedAmount <= 0) {
      return
    }
    onSubmit({
      amountSats: parsedAmount,
      description: labelInput.trim() || undefined,
      kind: 'lightning'
    })
  }

  function handleSubmitArk() {
    if (!selectedAccountId) {
      return
    }
    onSubmit({
      accountId: selectedAccountId,
      kind: 'ark',
      label: labelInput.trim() || undefined
    })
  }

  function handleSubmitArkLightning() {
    if (!selectedAccountId || parsedAmount <= 0) {
      return
    }
    onSubmit({
      accountId: selectedAccountId,
      amountSats: parsedAmount,
      description: labelInput.trim() || undefined,
      kind: 'arkLightning'
    })
  }

  function handleSubmitEcash() {
    if (!selectedAccountId || !selectedMintUrl || parsedAmount <= 0) {
      return
    }
    onSubmit({
      accountId: selectedAccountId,
      amountSats: parsedAmount,
      kind: 'ecash',
      memo: labelInput.trim() || undefined,
      mintUrl: selectedMintUrl
    })
  }

  function handleSubmitPsbt() {
    if (!validatedPsbt) {
      return
    }
    onSubmit({ kind: 'psbt', psbt: validatedPsbt.psbtBase64 })
  }

  function handleSubmitSignRequest() {
    if (!peerPubkey || !signContentInput.trim()) {
      return
    }
    onSubmit({
      content: signContentInput.trim(),
      kind: 'signRequest',
      label: labelInput.trim() || undefined,
      peerPubkey
    })
  }

  const hasBitcoin = accounts.bitcoin.length > 0
  const hasLightning = accounts.lightning !== null
  const hasArk = accounts.ark.length > 0
  const hasEcash = accounts.ecash.length > 0

  return (
    <SSModal visible={visible} onClose={handleClose} closeButtonVariant="ghost">
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {step === 'menu' ? (
          <SSVStack gap="md" style={styles.sheet}>
            <SSText size="lg" weight="medium" center>
              {t('nostrIdentity.chat.request.title')}
            </SSText>

            <SSVStack gap="xs">
              <SSText size="xs" color="muted" uppercase>
                {t('nostrIdentity.chat.request.sectionPayments')}
              </SSText>
              <OptionRow
                title={t('nostrIdentity.chat.request.bitcoin')}
                subtitle={
                  hasBitcoin
                    ? t('nostrIdentity.chat.request.accountCount', {
                        count: accounts.bitcoin.length
                      })
                    : t('nostrIdentity.chat.request.noActiveAccount')
                }
                disabled={!hasBitcoin}
                onPress={openBitcoin}
              />
              <OptionRow
                title={t('nostrIdentity.chat.request.lightning')}
                subtitle={
                  hasLightning
                    ? (accounts.lightning?.alias ??
                      accounts.lightning?.url ??
                      t('paymentMethod.type.lightning'))
                    : t('nostrIdentity.chat.request.noActiveAccount')
                }
                disabled={!hasLightning}
                onPress={openLightning}
              />
              <OptionRow
                title={t('nostrIdentity.chat.request.ark')}
                subtitle={
                  hasArk
                    ? t('nostrIdentity.chat.request.accountCount', {
                        count: accounts.ark.length
                      })
                    : t('nostrIdentity.chat.request.noActiveAccount')
                }
                disabled={!hasArk}
                onPress={openArk}
              />
              <OptionRow
                title={t('nostrIdentity.chat.request.arkLightning')}
                subtitle={
                  hasArk
                    ? t('nostrIdentity.chat.request.accountCount', {
                        count: accounts.ark.length
                      })
                    : t('nostrIdentity.chat.request.noActiveAccount')
                }
                disabled={!hasArk}
                onPress={openArkLightning}
              />
              <OptionRow
                title={t('nostrIdentity.chat.request.ecash')}
                subtitle={
                  hasEcash
                    ? t('nostrIdentity.chat.request.accountCount', {
                        count: accounts.ecash.length
                      })
                    : t('nostrIdentity.chat.request.noActiveAccount')
                }
                disabled={!hasEcash}
                onPress={openEcash}
              />
            </SSVStack>

            <SSVStack gap="xs">
              <SSText size="xs" color="muted" uppercase>
                {t('nostrIdentity.chat.request.sectionSigning')}
              </SSText>
              <OptionRow
                title={t('nostrIdentity.chat.request.psbt')}
                subtitle={
                  accounts.draftPsbts.length > 0
                    ? t('nostrIdentity.chat.request.draftPsbtCount', {
                        count: accounts.draftPsbts.length
                      })
                    : t('nostrIdentity.chat.request.psbtSubtitle')
                }
                onPress={openPsbt}
              />
              {peerPubkey ? (
                <OptionRow
                  title={t('nostrIdentity.chat.request.nostrSignature')}
                  subtitle={t(
                    'nostrIdentity.chat.request.nostrSignatureSubtitle'
                  )}
                  onPress={openSignRequest}
                />
              ) : null}
            </SSVStack>
          </SSVStack>
        ) : null}

        {step === 'bitcoin' ? (
          <SSVStack gap="md" style={styles.sheet}>
            <SSText size="lg" weight="medium" center>
              {t('nostrIdentity.chat.request.bitcoin')}
            </SSText>
            <SSVStack gap="xs">
              <SSText size="xs" color="muted" uppercase>
                {t('nostrIdentity.chat.request.selectReceivingAccount')}
              </SSText>
              {accounts.bitcoin.map((account) => (
                <SelectableAccountRow
                  key={account.id}
                  id={account.id}
                  name={account.name}
                  detail={`${formatMaskedSats(account.balanceSats, privacyMode)} · ${account.network}`}
                  selected={selectedAccountId === account.id}
                  onSelect={setSelectedAccountId}
                />
              ))}
            </SSVStack>
            <SSTextInput
              value={amountInput}
              onChangeText={setAmountInput}
              placeholder={t('nostrIdentity.chat.request.amountOptional')}
              keyboardType="number-pad"
            />
            <SSTextInput
              value={labelInput}
              onChangeText={setLabelInput}
              placeholder={t('nostrIdentity.chat.request.labelOptional')}
              maxLength={MAX_LABEL_LENGTH}
            />
            <SSButton
              label={t('nostrIdentity.chat.request.send')}
              onPress={handleSubmitBitcoin}
              variant="secondary"
              disabled={!selectedAccountId}
              loading={submitting}
            />
            <SSButton
              label={t('common.back')}
              onPress={resetToMenu}
              variant="ghost"
              disabled={submitting}
            />
          </SSVStack>
        ) : null}

        {step === 'lightning' ? (
          <SSVStack gap="md" style={styles.sheet}>
            <SSText size="lg" weight="medium" center>
              {t('nostrIdentity.chat.request.lightning')}
            </SSText>
            <View style={styles.optionRowSelected}>
              <SSText size="md" weight="medium">
                {accounts.lightning?.alias ?? t('paymentMethod.type.lightning')}
              </SSText>
              <SSText size="xs" color="muted" numberOfLines={1}>
                {accounts.lightning?.url ?? ''}
              </SSText>
            </View>
            <SSTextInput
              value={amountInput}
              onChangeText={setAmountInput}
              placeholder={t('nostrIdentity.chat.request.amountRequired')}
              keyboardType="number-pad"
            />
            <SSTextInput
              value={labelInput}
              onChangeText={setLabelInput}
              placeholder={t('nostrIdentity.chat.request.labelOptional')}
              maxLength={MAX_LABEL_LENGTH}
            />
            <SSButton
              label={t('nostrIdentity.chat.request.send')}
              onPress={handleSubmitLightning}
              variant="secondary"
              disabled={parsedAmount <= 0}
              loading={submitting}
            />
            <SSButton
              label={t('common.back')}
              onPress={resetToMenu}
              variant="ghost"
              disabled={submitting}
            />
          </SSVStack>
        ) : null}

        {step === 'ark' ? (
          <SSVStack gap="md" style={styles.sheet}>
            <SSText size="lg" weight="medium" center>
              {t('nostrIdentity.chat.request.ark')}
            </SSText>
            <SSVStack gap="xs">
              <SSText size="xs" color="muted" uppercase>
                {t('nostrIdentity.chat.request.selectReceivingAccount')}
              </SSText>
              {accounts.ark.map((account) => (
                <SelectableAccountRow
                  key={account.id}
                  id={account.id}
                  name={account.name}
                  detail={
                    account.balanceSats !== undefined
                      ? `${formatMaskedSats(account.balanceSats, privacyMode)} · ${account.network}`
                      : account.network
                  }
                  selected={selectedAccountId === account.id}
                  onSelect={setSelectedAccountId}
                />
              ))}
            </SSVStack>
            <SSTextInput
              value={labelInput}
              onChangeText={setLabelInput}
              placeholder={t('nostrIdentity.chat.request.labelOptional')}
              maxLength={MAX_LABEL_LENGTH}
            />
            <SSButton
              label={t('nostrIdentity.chat.request.send')}
              onPress={handleSubmitArk}
              variant="secondary"
              disabled={!selectedAccountId}
              loading={submitting}
            />
            <SSButton
              label={t('common.back')}
              onPress={resetToMenu}
              variant="ghost"
              disabled={submitting}
            />
          </SSVStack>
        ) : null}

        {step === 'arkLightning' ? (
          <SSVStack gap="md" style={styles.sheet}>
            <SSText size="lg" weight="medium" center>
              {t('nostrIdentity.chat.request.arkLightning')}
            </SSText>
            <SSVStack gap="xs">
              <SSText size="xs" color="muted" uppercase>
                {t('nostrIdentity.chat.request.selectReceivingAccount')}
              </SSText>
              {accounts.ark.map((account) => (
                <SelectableAccountRow
                  key={account.id}
                  id={account.id}
                  name={account.name}
                  detail={
                    account.balanceSats !== undefined
                      ? `${formatMaskedSats(account.balanceSats, privacyMode)} · ${account.network}`
                      : account.network
                  }
                  selected={selectedAccountId === account.id}
                  onSelect={setSelectedAccountId}
                />
              ))}
            </SSVStack>
            <SSTextInput
              value={amountInput}
              onChangeText={setAmountInput}
              placeholder={t('nostrIdentity.chat.request.amountRequired')}
              keyboardType="number-pad"
            />
            <SSTextInput
              value={labelInput}
              onChangeText={setLabelInput}
              placeholder={t('nostrIdentity.chat.request.labelOptional')}
              maxLength={MAX_LABEL_LENGTH}
            />
            <SSButton
              label={t('nostrIdentity.chat.request.send')}
              onPress={handleSubmitArkLightning}
              variant="secondary"
              disabled={!selectedAccountId || parsedAmount <= 0}
              loading={submitting}
            />
            <SSButton
              label={t('common.back')}
              onPress={resetToMenu}
              variant="ghost"
              disabled={submitting}
            />
          </SSVStack>
        ) : null}

        {step === 'ecash' ? (
          <SSVStack gap="md" style={styles.sheet}>
            <SSText size="lg" weight="medium" center>
              {t('nostrIdentity.chat.request.ecash')}
            </SSText>
            <SSVStack gap="xs">
              <SSText size="xs" color="muted" uppercase>
                {t('nostrIdentity.chat.request.selectReceivingAccount')}
              </SSText>
              {accounts.ecash.map((account) => (
                <SelectableAccountRow
                  key={account.id}
                  id={account.id}
                  name={account.name}
                  detail={account.mints[0]?.name ?? account.mints[0]?.url ?? ''}
                  selected={selectedAccountId === account.id}
                  onSelect={handleSelectEcashAccount}
                />
              ))}
            </SSVStack>
            {selectedEcashAccount && selectedEcashAccount.mints.length > 1 ? (
              <SSVStack gap="xs">
                <SSText size="xs" color="muted" uppercase>
                  {t('nostrIdentity.chat.request.selectMint')}
                </SSText>
                {selectedEcashAccount.mints.map((mint) => (
                  <SelectableAccountRow
                    key={mint.url}
                    id={mint.url}
                    name={mint.name ?? mint.url}
                    detail={formatMaskedSats(mint.balanceSats, privacyMode)}
                    selected={selectedMintUrl === mint.url}
                    onSelect={setSelectedMintUrl}
                  />
                ))}
              </SSVStack>
            ) : null}
            <SSTextInput
              value={amountInput}
              onChangeText={setAmountInput}
              placeholder={t('nostrIdentity.chat.request.amountRequired')}
              keyboardType="number-pad"
            />
            <SSTextInput
              value={labelInput}
              onChangeText={setLabelInput}
              placeholder={t('nostrIdentity.chat.request.labelOptional')}
              maxLength={MAX_LABEL_LENGTH}
            />
            <SSButton
              label={t('nostrIdentity.chat.request.send')}
              onPress={handleSubmitEcash}
              variant="secondary"
              disabled={
                !selectedAccountId || !selectedMintUrl || parsedAmount <= 0
              }
              loading={submitting}
            />
            <SSButton
              label={t('common.back')}
              onPress={resetToMenu}
              variant="ghost"
              disabled={submitting}
            />
          </SSVStack>
        ) : null}

        {step === 'psbt' ? (
          <SSVStack gap="md" style={styles.sheet}>
            <SSText size="lg" weight="medium" center>
              {t('nostrIdentity.chat.request.psbt')}
            </SSText>
            {accounts.draftPsbts.length > 0 ? (
              <SSVStack gap="xs">
                <SSText size="xs" color="muted" uppercase>
                  {t('nostrIdentity.chat.request.activeDrafts')}
                </SSText>
                {accounts.draftPsbts.map((draft) => (
                  <DraftPsbtRow
                    key={draft.accountId}
                    draft={draft}
                    onPick={handlePickDraftPsbt}
                  />
                ))}
              </SSVStack>
            ) : null}
            <SSVStack gap="xs">
              <SSText size="xs" color="muted" uppercase>
                {t('nostrIdentity.chat.request.pastePsbt')}
              </SSText>
              <SSTextInput
                value={psbtInput}
                onChangeText={setPsbtInput}
                placeholder={t('nostrIdentity.chat.request.psbtPlaceholder')}
                multiline
                align="left"
              />
              {psbtInput.trim().length > 0 ? (
                <SSText
                  size="xs"
                  color={validatedPsbt ? 'white' : 'muted'}
                  type="mono"
                >
                  {validatedPsbt
                    ? validatedPsbt.details.keyCount > 1
                      ? t('nostrIdentity.chat.request.psbtMultisigSummary', {
                          collected:
                            validatedPsbt.details.collectedSignatures.length,
                          required: validatedPsbt.details.keysRequired,
                          total: validatedPsbt.details.keyCount,
                          txid: formatTxId(validatedPsbt.details.txid)
                        })
                      : formatTxId(validatedPsbt.details.txid)
                    : t('account.nostrSync.devicesGroupChat.invalidPsbt')}
                </SSText>
              ) : null}
              <SSButton
                label={t('common.paste')}
                onPress={handlePastePsbt}
                variant="outline"
              />
            </SSVStack>
            <SSButton
              label={t('nostrIdentity.chat.request.send')}
              onPress={handleSubmitPsbt}
              variant="secondary"
              disabled={!validatedPsbt}
              loading={submitting}
            />
            <SSButton
              label={t('common.back')}
              onPress={resetToMenu}
              variant="ghost"
              disabled={submitting}
            />
          </SSVStack>
        ) : null}

        {step === 'signRequest' ? (
          <SSVStack gap="md" style={styles.sheet}>
            <SSText size="lg" weight="medium" center>
              {t('nostrIdentity.chat.request.nostrSignature')}
            </SSText>
            <SSText size="sm" color="muted" center>
              {t('nostrIdentity.chat.request.nostrSignatureHint')}
            </SSText>
            <SSTextInput
              value={labelInput}
              onChangeText={setLabelInput}
              placeholder={t('nostrIdentity.chat.request.labelOptional')}
              maxLength={MAX_LABEL_LENGTH}
            />
            <SSTextInput
              value={signContentInput}
              onChangeText={setSignContentInput}
              placeholder={t(
                'nostrIdentity.chat.request.nostrSignaturePlaceholder'
              )}
              multiline
              maxLength={MAX_NOTE_LENGTH}
              align="left"
            />
            <SSButton
              label={t('nostrIdentity.chat.request.send')}
              onPress={handleSubmitSignRequest}
              variant="secondary"
              disabled={!signContentInput.trim()}
              loading={submitting}
            />
            <SSButton
              label={t('common.back')}
              onPress={resetToMenu}
              variant="ghost"
              disabled={submitting}
            />
          </SSVStack>
        ) : null}
      </ScrollView>
    </SSModal>
  )
}

const styles = StyleSheet.create({
  accountRowHeader: {
    alignItems: 'center'
  },
  flexOne: {
    flex: 1
  },
  optionRow: {
    backgroundColor: Colors.gray[925],
    borderColor: Colors.gray[800],
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  optionRowDisabled: {
    opacity: 0.45
  },
  optionRowSelected: {
    backgroundColor: Colors.gray[900],
    borderColor: Colors.white,
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  scroll: {
    maxHeight: '85%',
    width: '100%'
  },
  scrollContent: {
    paddingBottom: 12
  },
  selectedTag: {
    color: Colors.white
  },
  sheet: {
    width: '100%'
  }
})

export default SSChatRequestSheet
