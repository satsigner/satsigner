import * as Clipboard from 'expo-clipboard'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { SSIconChevronDown, SSIconChevronUp } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSPressable from '@/components/SSPressable'
import { SSPriceDatePickerContent } from '@/components/SSPriceDateSheet'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { FIAT_DATA_SETTINGS_ROUTE } from '@/constants/routes'
import type { ChatRequestInput } from '@/hooks/useChatRequestGenerator'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { usePriceAtDate } from '@/hooks/usePriceAtDate'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { Currency } from '@/types/models/Blockchain'
import type {
  ChatAgentAction,
  ChatAgentActionId,
  ChatRequestAccounts,
  ChatRequestAmountMode,
  ChatRequestDraftPsbt,
  ChatRequestRail
} from '@/utils/chatRequestBuilder'
import {
  buildChatAgentTopupCommand,
  CHAT_AGENT_ACTIONS,
  CHAT_AGENT_TOPUP_PRESETS_SATS,
  convertChatRequestSatsToFiatInput,
  parseChatRequestAmountSats,
  parseChatRequestFiatInput,
  validateChatPsbt
} from '@/utils/chatRequestBuilder'
import { satsToFiat } from '@/utils/fiat'
import {
  formatDate,
  formatMaskedSats,
  formatNumber,
  formatTxId
} from '@/utils/format'
import { isSamePriceDay } from '@/utils/priceAtDate'
import { appendLabelNote, buildPriceLabelNote } from '@/utils/receivePriceLabel'

const ROW_ACTIVE_OPACITY = 0.65
const MAX_NOTE_LENGTH = 500
const MAX_LABEL_LENGTH = 120
const CHEVRON_WIDTH = 12
const CHEVRON_HEIGHT = 6

const AGENT_ACTION_LABEL_KEYS: Record<
  ChatAgentActionId,
  { subtitle: string; title: string }
> = {
  deleteSession: {
    subtitle: 'nostrIdentity.chat.request.agentAction.deleteSessionSubtitle',
    title: 'nostrIdentity.chat.request.agentAction.deleteSession'
  },
  newSession: {
    subtitle: 'nostrIdentity.chat.request.agentAction.newSessionSubtitle',
    title: 'nostrIdentity.chat.request.agentAction.newSession'
  },
  restart: {
    subtitle: 'nostrIdentity.chat.request.agentAction.restartSubtitle',
    title: 'nostrIdentity.chat.request.agentAction.restart'
  },
  sessions: {
    subtitle: 'nostrIdentity.chat.request.agentAction.sessionsSubtitle',
    title: 'nostrIdentity.chat.request.agentAction.sessions'
  },
  status: {
    subtitle: 'nostrIdentity.chat.request.agentAction.statusSubtitle',
    title: 'nostrIdentity.chat.request.agentAction.status'
  },
  stop: {
    subtitle: 'nostrIdentity.chat.request.agentAction.stopSubtitle',
    title: 'nostrIdentity.chat.request.agentAction.stop'
  },
  usage: {
    subtitle: 'nostrIdentity.chat.request.agentAction.usageSubtitle',
    title: 'nostrIdentity.chat.request.agentAction.usage'
  },
  verboseOff: {
    subtitle: 'nostrIdentity.chat.request.agentAction.verboseOffSubtitle',
    title: 'nostrIdentity.chat.request.agentAction.verboseOff'
  },
  verboseOn: {
    subtitle: 'nostrIdentity.chat.request.agentAction.verboseOnSubtitle',
    title: 'nostrIdentity.chat.request.agentAction.verboseOn'
  }
}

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

type PsbtSummary = Pick<
  ChatRequestDraftPsbt,
  'collectedCount' | 'keyCount' | 'keysRequired' | 'txid'
>

function formatPsbtSummary({
  collectedCount,
  keyCount,
  keysRequired,
  txid
}: PsbtSummary): string {
  if (keyCount <= 1) {
    return formatTxId(txid)
  }
  return t('nostrIdentity.chat.request.psbtMultisigSummary', {
    collected: collectedCount,
    required: keysRequired,
    total: keyCount,
    txid: formatTxId(txid)
  })
}

function getAmountToggleLabel(
  amountMode: ChatRequestAmountMode,
  fiatPreview: string,
  parsedAmount: number,
  fiatCurrency: Currency
): string {
  if (amountMode === 'sats') {
    return fiatPreview
      ? `≈ ${fiatPreview} ${fiatCurrency}`
      : `${t('receive.enterIn')} ${fiatCurrency}`
  }
  return parsedAmount > 0
    ? `≈ ${parsedAmount.toLocaleString()} ${t('bitcoin.sats')}`
    : `${t('receive.enterIn')} ${t('bitcoin.sats')}`
}

type DraftPsbtRowProps = {
  draft: ChatRequestDraftPsbt
  onPick: (psbtBase64: string) => void
}

function DraftPsbtRow({ draft, onPick }: DraftPsbtRowProps) {
  function handlePress() {
    onPick(draft.psbtBase64)
  }

  return (
    <OptionRow
      title={draft.accountName}
      subtitle={formatPsbtSummary(draft)}
      onPress={handlePress}
    />
  )
}

type AgentActionRowProps = {
  action: ChatAgentAction
  disabled?: boolean
  onRun: (command: string) => void
}

function AgentActionRow({
  action,
  disabled = false,
  onRun
}: AgentActionRowProps) {
  function handlePress() {
    onRun(action.command)
  }

  const keys = AGENT_ACTION_LABEL_KEYS[action.id]

  return (
    <SSPressable
      disabled={disabled}
      onPress={handlePress}
      activeOpacity={ROW_ACTIVE_OPACITY}
      style={[styles.optionRow, disabled && styles.optionRowDisabled]}
    >
      <SSHStack justifyBetween style={styles.accountRowHeader} gap="sm">
        <SSVStack gap="xxs" style={styles.flexOne}>
          <SSText
            size="md"
            weight="medium"
            color={disabled ? 'muted' : 'white'}
          >
            {t(keys.title)}
          </SSText>
          <SSText size="xs" color="muted" numberOfLines={1}>
            {t(keys.subtitle)}
          </SSText>
        </SSVStack>
        <SSText size="xs" color="muted" type="mono">
          {action.command}
        </SSText>
      </SSHStack>
    </SSPressable>
  )
}

type AgentTopupChipProps = {
  amountSats: number
  disabled?: boolean
  onRun: (command: string) => void
}

function AgentTopupChip({
  amountSats,
  disabled = false,
  onRun
}: AgentTopupChipProps) {
  function handlePress() {
    onRun(buildChatAgentTopupCommand(amountSats))
  }

  return (
    <SSPressable
      disabled={disabled}
      onPress={handlePress}
      activeOpacity={ROW_ACTIVE_OPACITY}
      style={[styles.topupChip, disabled && styles.optionRowDisabled]}
    >
      <SSText size="xs" weight="medium" color={disabled ? 'muted' : 'white'}>
        {`${formatNumber(amountSats)} ${t('bitcoin.sats')}`}
      </SSText>
    </SSPressable>
  )
}

type AmountInputSectionProps = {
  amountMode: ChatRequestAmountMode
  amountInput: string
  fiatInput: string
  parsedAmount: number
  optional: boolean
  fiatCurrency: Currency
  conversionPrice: number
  priceDate?: Date
  onAmountInputChange: (value: string) => void
  onFiatInputChange: (value: string) => void
  onToggleAmountMode: () => void
  onOpenPriceDate: () => void
  onAddPriceToLabel: () => void
}

function AmountInputSection({
  amountMode,
  amountInput,
  fiatInput,
  parsedAmount,
  optional,
  fiatCurrency,
  conversionPrice,
  priceDate,
  onAmountInputChange,
  onFiatInputChange,
  onToggleAmountMode,
  onOpenPriceDate,
  onAddPriceToLabel
}: AmountInputSectionProps) {
  const fiatPlaceholder = optional
    ? t('nostrIdentity.chat.request.amountFiatOptional', {
        currency: fiatCurrency
      })
    : t('nostrIdentity.chat.request.amountFiatRequired', {
        currency: fiatCurrency
      })
  const satsPlaceholder = optional
    ? t('nostrIdentity.chat.request.amountOptional')
    : t('nostrIdentity.chat.request.amountRequired')

  const fiatPreview =
    amountMode === 'sats' && parsedAmount > 0 && conversionPrice > 0
      ? convertChatRequestSatsToFiatInput(parsedAmount, conversionPrice)
      : ''

  const toggleLabel = getAmountToggleLabel(
    amountMode,
    fiatPreview,
    parsedAmount,
    fiatCurrency
  )

  return (
    <SSVStack gap="xs">
      {amountMode === 'sats' ? (
        <SSTextInput
          value={amountInput}
          onChangeText={onAmountInputChange}
          placeholder={satsPlaceholder}
          keyboardType="number-pad"
        />
      ) : (
        <SSTextInput
          value={fiatInput}
          onChangeText={onFiatInputChange}
          placeholder={fiatPlaceholder}
          keyboardType="decimal-pad"
        />
      )}
      {conversionPrice > 0 ? (
        <SSText
          color="muted"
          size="xs"
          center
          onPress={onToggleAmountMode}
          style={styles.switchableAmount}
        >
          {toggleLabel}
        </SSText>
      ) : null}
      {priceDate ? (
        <SSText color="muted" size="xs" center>
          {t('receive.priceDate.rateOn', {
            currency: fiatCurrency,
            date: formatDate(priceDate),
            price: formatNumber(conversionPrice)
          })}
        </SSText>
      ) : null}
      <SSHStack gap="xs">
        <SSButton
          label={
            priceDate ? formatDate(priceDate) : t('receive.priceDate.setDate')
          }
          variant="subtle"
          onPress={onOpenPriceDate}
          style={styles.flexOne}
        />
        {conversionPrice > 0 ? (
          <SSButton
            label={t('receive.priceLabel.add')}
            variant="subtle"
            onPress={onAddPriceToLabel}
            style={styles.flexOne}
          />
        ) : null}
      </SSHStack>
    </SSVStack>
  )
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
  const router = useRouter()
  const { btcPrice, fiatCurrency } = useDisplayPreferences()
  const [step, setStep] = useState<SheetStep>('menu')
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [selectedMintUrl, setSelectedMintUrl] = useState('')
  const [amountMode, setAmountMode] = useState<ChatRequestAmountMode>('sats')
  const [amountInput, setAmountInput] = useState('')
  const [fiatInput, setFiatInput] = useState('')
  const [priceDate, setPriceDate] = useState<Date>()
  const [pendingPriceDate, setPendingPriceDate] = useState(() => new Date())
  const [priceDatePickerKey, setPriceDatePickerKey] = useState(0)
  const [pickingPriceDate, setPickingPriceDate] = useState(false)
  const [labelInput, setLabelInput] = useState('')
  const [psbtInput, setPsbtInput] = useState('')
  const [signContentInput, setSignContentInput] = useState('')
  const [agentActionsOpen, setAgentActionsOpen] = useState(false)
  const [wasVisible, setWasVisible] = useState(visible)

  const datedPrice = usePriceAtDate(priceDate, fiatCurrency)
  const pendingPrice = usePriceAtDate(
    pickingPriceDate ? pendingPriceDate : undefined,
    fiatCurrency
  )
  const conversionPrice = priceDate ? (datedPrice.price ?? 0) : btcPrice

  function resetAmountState() {
    setAmountMode('sats')
    setAmountInput('')
    setFiatInput('')
    setPriceDate(undefined)
    setPickingPriceDate(false)
  }

  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (!visible) {
      setStep('menu')
      setSelectedAccountId('')
      setSelectedMintUrl('')
      resetAmountState()
      setLabelInput('')
      setPsbtInput('')
      setSignContentInput('')
      setAgentActionsOpen(false)
    }
  }

  function resetToMenu() {
    if (submitting) {
      return
    }
    setStep('menu')
    resetAmountState()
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
    resetAmountState()
    setLabelInput('')
    setStep('bitcoin')
  }

  function openLightning() {
    resetAmountState()
    setLabelInput('')
    setStep('lightning')
  }

  function openArk() {
    setSelectedAccountId(accounts.ark[0]?.id ?? '')
    resetAmountState()
    setLabelInput('')
    setStep('ark')
  }

  function openArkLightning() {
    setSelectedAccountId(accounts.ark[0]?.id ?? '')
    resetAmountState()
    setLabelInput('')
    setStep('arkLightning')
  }

  function openEcash() {
    const [first] = accounts.ecash
    setSelectedAccountId(first?.id ?? '')
    setSelectedMintUrl(first?.mints[0]?.url ?? '')
    resetAmountState()
    setLabelInput('')
    setStep('ecash')
  }

  function openPsbt() {
    resetAmountState()
    setPsbtInput('')
    setStep('psbt')
  }

  function openSignRequest() {
    resetAmountState()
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

  function handleToggleAgentActions() {
    setAgentActionsOpen((open) => !open)
  }

  function handleRunAgentCommand(command: string) {
    if (submitting) {
      return
    }
    onSubmit({ command, kind: 'agentCommand' })
  }

  const parsedAmount = parseChatRequestAmountSats({
    fiatInput,
    mode: amountMode,
    price: conversionPrice,
    satsInput: amountInput
  })
  const validatedPsbt = step === 'psbt' ? validateChatPsbt(psbtInput) : null
  const psbtPreview = validatedPsbt
    ? formatPsbtSummary({
        collectedCount: validatedPsbt.details.collectedSignatures.length,
        keyCount: validatedPsbt.details.keyCount,
        keysRequired: validatedPsbt.details.keysRequired,
        txid: validatedPsbt.details.txid
      })
    : t('account.nostrSync.devicesGroupChat.invalidPsbt')
  const selectedEcashAccount = accounts.ecash.find(
    (a) => a.id === selectedAccountId
  )

  function handleToggleAmountMode() {
    if (!(conversionPrice > 0)) {
      return
    }
    if (amountMode === 'sats') {
      setFiatInput(
        parsedAmount > 0
          ? convertChatRequestSatsToFiatInput(parsedAmount, conversionPrice)
          : ''
      )
      setAmountMode('fiat')
      return
    }
    setAmountInput(parsedAmount > 0 ? String(parsedAmount) : '')
    setAmountMode('sats')
  }

  function handleOpenPriceDate() {
    const openDate = priceDate ?? new Date()
    if (!isSamePriceDay(openDate, pendingPriceDate)) {
      setPendingPriceDate(openDate)
      setPriceDatePickerKey((key) => key + 1)
    }
    setPickingPriceDate(true)
  }

  function handleApplyPriceDate() {
    if (pendingPrice.price === undefined) {
      return
    }
    setPriceDate(pendingPriceDate)
    setPickingPriceDate(false)
  }

  function handleUseCurrentPrice() {
    setPriceDate(undefined)
    setPickingPriceDate(false)
  }

  function handleCancelPriceDate() {
    setPickingPriceDate(false)
  }

  function handleOpenPriceSettings() {
    setPickingPriceDate(false)
    onClose()
    router.navigate(FIAT_DATA_SETTINGS_ROUTE)
  }

  function handleAddPriceToLabel() {
    if (!(conversionPrice > 0)) {
      return
    }
    const fiatAmount =
      amountMode === 'fiat'
        ? (parseChatRequestFiatInput(fiatInput) ?? 0)
        : satsToFiat(parsedAmount, conversionPrice, true)
    const note = buildPriceLabelNote({
      currency: fiatCurrency,
      date: priceDate ?? new Date(),
      fiatAmount,
      price: conversionPrice
    })
    setLabelInput(appendLabelNote(labelInput, note))
  }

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
    <SSModal
      visible={visible}
      fullOpacity
      onClose={handleClose}
      closeButtonVariant="ghost"
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {pickingPriceDate ? (
          <SSVStack gap="md" style={styles.sheet}>
            <SSText size="lg" weight="medium" center>
              {t('receive.priceDate.title')}
            </SSText>
            <SSPriceDatePickerContent
              date={pendingPriceDate}
              pickerKey={priceDatePickerKey}
              currency={fiatCurrency}
              price={pendingPrice.price}
              isLoading={pendingPrice.isLoading}
              isHistoricalEnabled={pendingPrice.isHistoricalEnabled}
              onDateChange={setPendingPriceDate}
              onApply={handleApplyPriceDate}
              onUseCurrentPrice={handleUseCurrentPrice}
              onOpenPriceSettings={handleOpenPriceSettings}
            />
            <SSButton
              label={t('common.back')}
              onPress={handleCancelPriceDate}
              variant="ghost"
            />
          </SSVStack>
        ) : null}

        {!pickingPriceDate && step === 'menu' ? (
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

            <SSVStack gap="xs">
              <SSPressable
                onPress={handleToggleAgentActions}
                activeOpacity={ROW_ACTIVE_OPACITY}
                style={styles.collapsibleHeader}
                accessibilityRole="button"
                accessibilityState={{ expanded: agentActionsOpen }}
              >
                <SSHStack justifyBetween style={styles.accountRowHeader}>
                  <SSVStack gap="xxs" style={styles.flexOne}>
                    <SSText size="xs" color="muted" uppercase>
                      {t('nostrIdentity.chat.request.sectionAgentActions')}
                    </SSText>
                    <SSText size="xs" color="muted" numberOfLines={1}>
                      {t('nostrIdentity.chat.request.agentActionsSubtitle')}
                    </SSText>
                  </SSVStack>
                  {agentActionsOpen ? (
                    <SSIconChevronUp
                      width={CHEVRON_WIDTH}
                      height={CHEVRON_HEIGHT}
                    />
                  ) : (
                    <SSIconChevronDown
                      width={CHEVRON_WIDTH}
                      height={CHEVRON_HEIGHT}
                    />
                  )}
                </SSHStack>
              </SSPressable>

              {agentActionsOpen ? (
                <SSVStack gap="xs">
                  <View style={styles.optionRow}>
                    <SSVStack gap="xs">
                      <SSHStack justifyBetween style={styles.accountRowHeader}>
                        <SSVStack gap="xxs" style={styles.flexOne}>
                          <SSText size="md" weight="medium">
                            {t('nostrIdentity.chat.request.agentAction.topup')}
                          </SSText>
                          <SSText size="xs" color="muted" numberOfLines={1}>
                            {t(
                              'nostrIdentity.chat.request.agentAction.topupSubtitle'
                            )}
                          </SSText>
                        </SSVStack>
                        <SSText size="xs" color="muted" type="mono">
                          !pi topup
                        </SSText>
                      </SSHStack>
                      <View style={styles.topupChipRow}>
                        {CHAT_AGENT_TOPUP_PRESETS_SATS.map((amountSats) => (
                          <AgentTopupChip
                            key={amountSats}
                            amountSats={amountSats}
                            disabled={submitting}
                            onRun={handleRunAgentCommand}
                          />
                        ))}
                      </View>
                    </SSVStack>
                  </View>

                  {CHAT_AGENT_ACTIONS.map((action) => (
                    <AgentActionRow
                      key={action.id}
                      action={action}
                      disabled={submitting}
                      onRun={handleRunAgentCommand}
                    />
                  ))}
                </SSVStack>
              ) : null}
            </SSVStack>
          </SSVStack>
        ) : null}

        {!pickingPriceDate && step === 'bitcoin' ? (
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
            <AmountInputSection
              amountMode={amountMode}
              amountInput={amountInput}
              fiatInput={fiatInput}
              parsedAmount={parsedAmount}
              optional
              fiatCurrency={fiatCurrency}
              conversionPrice={conversionPrice}
              priceDate={priceDate}
              onAmountInputChange={setAmountInput}
              onFiatInputChange={setFiatInput}
              onToggleAmountMode={handleToggleAmountMode}
              onOpenPriceDate={handleOpenPriceDate}
              onAddPriceToLabel={handleAddPriceToLabel}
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

        {!pickingPriceDate && step === 'lightning' ? (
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
            <AmountInputSection
              amountMode={amountMode}
              amountInput={amountInput}
              fiatInput={fiatInput}
              parsedAmount={parsedAmount}
              optional={false}
              fiatCurrency={fiatCurrency}
              conversionPrice={conversionPrice}
              priceDate={priceDate}
              onAmountInputChange={setAmountInput}
              onFiatInputChange={setFiatInput}
              onToggleAmountMode={handleToggleAmountMode}
              onOpenPriceDate={handleOpenPriceDate}
              onAddPriceToLabel={handleAddPriceToLabel}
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

        {!pickingPriceDate && step === 'ark' ? (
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

        {!pickingPriceDate && step === 'arkLightning' ? (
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
            <AmountInputSection
              amountMode={amountMode}
              amountInput={amountInput}
              fiatInput={fiatInput}
              parsedAmount={parsedAmount}
              optional={false}
              fiatCurrency={fiatCurrency}
              conversionPrice={conversionPrice}
              priceDate={priceDate}
              onAmountInputChange={setAmountInput}
              onFiatInputChange={setFiatInput}
              onToggleAmountMode={handleToggleAmountMode}
              onOpenPriceDate={handleOpenPriceDate}
              onAddPriceToLabel={handleAddPriceToLabel}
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

        {!pickingPriceDate && step === 'ecash' ? (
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
            <AmountInputSection
              amountMode={amountMode}
              amountInput={amountInput}
              fiatInput={fiatInput}
              parsedAmount={parsedAmount}
              optional={false}
              fiatCurrency={fiatCurrency}
              conversionPrice={conversionPrice}
              priceDate={priceDate}
              onAmountInputChange={setAmountInput}
              onFiatInputChange={setFiatInput}
              onToggleAmountMode={handleToggleAmountMode}
              onOpenPriceDate={handleOpenPriceDate}
              onAddPriceToLabel={handleAddPriceToLabel}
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

        {!pickingPriceDate && step === 'psbt' ? (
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
                  {psbtPreview}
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

        {!pickingPriceDate && step === 'signRequest' ? (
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
  collapsibleHeader: {
    backgroundColor: Colors.gray[925],
    borderColor: Colors.gray[800],
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12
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
  },
  switchableAmount: {
    textDecorationLine: 'underline'
  },
  topupChip: {
    backgroundColor: Colors.gray[850],
    borderColor: Colors.gray[700],
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  topupChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  }
})

export default SSChatRequestSheet
