import { useQuery } from '@tanstack/react-query'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { toast } from 'sonner-native'

import SSAmountDisplay from '@/components/SSAmountDisplay'
import SSArkSpendableBalance from '@/components/SSArkSpendableBalance'
import SSBrantaLookupModal from '@/components/SSBrantaLookupModal'
import SSBrantaLookupNotice from '@/components/SSBrantaLookupNotice'
import SSBrantaPayee from '@/components/SSBrantaPayee'
import SSButton from '@/components/SSButton'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import {
  ARK_CONFIRM_COUNTERPARTY_TRUNCATE_CHARS,
  ARK_KIND_LABEL_KEYS
} from '@/constants/ark'
import { useArkAccount } from '@/hooks/useArkAccount'
import { useArkFeeEstimate } from '@/hooks/useArkFeeEstimate'
import { useArkLnurlPayDetails } from '@/hooks/useArkLnurlPay'
import { useArkSend } from '@/hooks/useArkSend'
import { useArkSpendableBalance } from '@/hooks/useArkSpendableBalance'
import { useBrantaPayeeLookup } from '@/hooks/useBrantaPayeeLookup'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import type {
  ArkSendInput,
  ArkSendOutcome,
  ArkDestinationDraft
} from '@/types/models/Ark'
import { arkSendFeeRequest } from '@/utils/ark'
import {
  arkBrantaDestination,
  parseArkDestination
} from '@/utils/arkDestination'
import {
  getArkSendErrorMessage,
  isArkOutcomeUnknownError
} from '@/utils/arkError'
import {
  formatArkInvoiceLabel,
  truncateArkCounterparty
} from '@/utils/arkMovement'
import { resolveArkPaymentCost } from '@/utils/arkPaymentCost'
import { bitcoinjsNetwork } from '@/utils/bitcoin'
import { millisatsToSats } from '@/utils/bitcoinUnits'
import { formatFiatPrice, formatNumber } from '@/utils/format'
import { validateAddress } from '@/utils/validation'

import { ArkInvoiceStats, styles } from '../../[id]/pay-invoice'

function ArkSendConfirmTitle() {
  return <SSText uppercase>{t('ark.send.confirmTitle')}</SSText>
}

const SCREEN_OPTIONS = {
  headerRight: undefined,
  headerTitle: ArkSendConfirmTitle
}

export default function ArkSendConfirmPage() {
  const router = useRouter()
  const { destination, id } = useLocalSearchParams<{
    destination: string
    id: string
  }>()
  const parsedQuery = useQuery<ArkDestinationDraft>({
    enabled: Boolean(destination),
    queryFn: async () => {
      const parsed = await parseArkDestination(destination ?? '')
      if (!parsed.ok) {
        throw new Error(t('ark.send.error.invalidDestination'))
      }
      return parsed.draft
    },
    queryKey: ['ark', 'send', 'parse', destination],
    staleTime: Infinity
  })
  const draft = parsedQuery.data

  const {
    isMismatch: isBrantaMismatch,
    lookup: lookupBrantaDestination,
    mode: brantaLookupMode,
    notice: brantaNotice,
    payee: brantaPayee,
    verifyLatest: verifyBrantaDestination
  } = useBrantaPayeeLookup(draft ? arkBrantaDestination(draft) : null)
  const automaticLookup = brantaLookupMode === 'always'

  // The payee lives in the lookup hook, so a cached result would leave a
  // revisited screen without one. Drop the query once the screen unmounts.
  const payeeQuery = useQuery({
    enabled: Boolean(destination) && automaticLookup,
    gcTime: 0,
    queryFn: () => lookupBrantaDestination(destination ?? ''),
    queryKey: ['branta', 'payee', destination],
    staleTime: Infinity
  })

  const [amountInput, setAmountInput] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const sendMutation = useArkSend(id)
  const {
    isError: isBalanceError,
    retry: retryBalance,
    spendableSats
  } = useArkSpendableBalance(id)
  const account = useArkAccount(id)

  const { btcPrice, currencyUnit, fiatCurrency, privacyMode, useZeroPadding } =
    useDisplayPreferences()

  const lnurlPayDetailsQuery = useArkLnurlPayDetails(
    draft?.kind === 'lnurl' ? draft.lnurl : undefined
  )
  const lnurlPayDetails = lnurlPayDetailsQuery.data
  const lnurlMinSats = lnurlPayDetails
    ? millisatsToSats(lnurlPayDetails.minSendable, 'ceil')
    : undefined
  const lnurlMaxSats = lnurlPayDetails
    ? millisatsToSats(lnurlPayDetails.maxSendable, 'floor')
    : undefined
  const lnurlCommentAllowed = lnurlPayDetails?.commentAllowed
  const amountFromInvoice =
    draft?.kind === 'bolt11' ? draft.amountSatsFromInvoice : undefined
  const requestedAmountSats =
    draft && 'requestedAmountSats' in draft
      ? draft.requestedAmountSats
      : lnurlMinSats
  const effectiveAmountInput = amountInput ?? String(requestedAmountSats ?? '')
  const amountSats =
    amountFromInvoice ?? (Number.parseInt(effectiveAmountInput, 10) || 0)
  const amountIsEditable = amountFromInvoice === undefined
  const showCommentField =
    draft?.kind === 'lnaddress' || draft?.kind === 'lnurl'

  const onchainAddressNetworkValid =
    draft?.kind === 'onchain' && account
      ? validateAddress(draft.address, bitcoinjsNetwork(account.network))
      : true

  const lnurlAmountInRange =
    draft?.kind !== 'lnurl' ||
    lnurlMinSats === undefined ||
    lnurlMaxSats === undefined ||
    (amountSats >= lnurlMinSats && amountSats <= lnurlMaxSats)

  const debouncedAmountSats = useDebouncedValue(amountSats)
  const feeEstimateQuery = useArkFeeEstimate({
    accountId: id,
    keepPrevious: true,
    request: draft ? arkSendFeeRequest(draft, debouncedAmountSats) : null
  })
  const paymentCost = resolveArkPaymentCost({
    amountSats,
    debouncedAmountSats,
    feeSats: feeEstimateQuery.data?.feeSats,
    isBalanceError,
    isFeeError: feeEstimateQuery.isError,
    isFeeFetching: feeEstimateQuery.isFetching,
    isFeePlaceholder: feeEstimateQuery.isPlaceholderData,
    spendableSats
  })
  const canConfirm =
    !!draft &&
    paymentCost.canConfirm &&
    !sendMutation.isPending &&
    onchainAddressNetworkValid &&
    lnurlAmountInRange &&
    (draft.kind !== 'lnurl' || !lnurlPayDetailsQuery.isLoading) &&
    !(automaticLookup && payeeQuery.isPending)

  function handleAmountChange(text: string) {
    setAmountInput(text.replaceAll(/[^0-9]/g, ''))
  }

  const lnurlDetailsLoading =
    draft?.kind === 'lnurl' && lnurlPayDetailsQuery.isLoading
  const lnurlDetailsError =
    draft?.kind === 'lnurl' && !!lnurlPayDetailsQuery.error

  function handleRetryFeeEstimate() {
    void feeEstimateQuery.refetch()
  }

  function returnToAccount() {
    router.dismissTo({
      params: { id },
      pathname: '/signer/ark/account/[id]'
    })
  }

  function handleConfirm() {
    if (sendMutation.isPending) {
      return
    }
    if (!draft) {
      return
    }
    if (amountSats <= 0) {
      toast.error(t('ark.error.invalidAmount'))
      return
    }
    const input = buildSendInput(draft, amountSats, comment)
    if (isBrantaMismatch(arkBrantaDestination(input))) {
      toast.error(t('settings.branta.mismatch'))
      return
    }
    sendMutation.mutate(input, {
      onError: (error) => {
        toast.error(getArkSendErrorMessage(error))
        if (isArkOutcomeUnknownError(error)) {
          returnToAccount()
        }
      },
      onSuccess: (outcome) => {
        toast.success(t(successToastKey(outcome)))
        returnToAccount()
      }
    })
  }

  return (
    <SSMainLayout>
      <Stack.Screen options={SCREEN_OPTIONS} />
      <SSScrollView>
        <SSVStack gap="lg" style={styles.container}>
          {parsedQuery.isLoading && (
            <SSText color="muted" center>
              {t('common.loading')}
            </SSText>
          )}
          {parsedQuery.error && (
            <SSText style={{ color: Colors.warning }} center>
              {t('ark.send.error.invalidDestination')}
            </SSText>
          )}
          {draft && (
            <>
              <SSVStack gap="xs">
                <SSText color="muted" size="xs" uppercase>
                  {t(ARK_KIND_LABEL_KEYS[draft.kind])}
                </SSText>
                <View style={styles.destinationBox}>
                  <SSClipboardCopy text={destinationSource(draft)}>
                    <SSText color="muted" size="xs" style={styles.monospace}>
                      {destinationDisplay(draft, privacyMode)}
                    </SSText>
                  </SSClipboardCopy>
                </View>
                {draft.kind === 'onchain' && !onchainAddressNetworkValid && (
                  <SSText size="xs" style={{ color: Colors.warning }}>
                    {t('ark.send.error.addressNetworkMismatch')}
                  </SSText>
                )}
              </SSVStack>
              <SSBrantaLookupModal />
              {brantaPayee ? <SSBrantaPayee payee={brantaPayee} /> : null}
              <SSBrantaLookupNotice notice={brantaNotice} />
              {brantaLookupMode === 'manual' ? (
                <SSButton
                  label={t('settings.branta.verify')}
                  variant="outline"
                  onPress={() => {
                    void verifyBrantaDestination(destination ?? '')
                  }}
                />
              ) : null}
              {draft.kind === 'bolt11' && draft.description && (
                <SSVStack gap="xs">
                  <SSText color="muted" size="xs" uppercase>
                    {t('common.description')}
                  </SSText>
                  <SSText size="md">{draft.description}</SSText>
                </SSVStack>
              )}
              <SSVStack gap="xs">
                <SSText color="muted" size="xs" uppercase>
                  {amountIsEditable
                    ? `${t('ark.send.amount')} (${t('bitcoin.sats')})`
                    : t('ark.send.amount')}
                </SSText>
                {lnurlDetailsLoading && (
                  <SSText color="muted" size="xs">
                    {t('ark.send.lnurlFetching')}
                  </SSText>
                )}
                {lnurlDetailsError && (
                  <SSText size="xs" style={{ color: Colors.warning }}>
                    {t('ark.send.error.lnurlFetch')}
                  </SSText>
                )}
                {draft.kind === 'lnurl' &&
                  lnurlMinSats !== undefined &&
                  lnurlMaxSats !== undefined && (
                    <SSText color="muted" size="xs">
                      {t('ark.send.lnurlRange', {
                        max: formatNumber(lnurlMaxSats),
                        min: formatNumber(lnurlMinSats)
                      })}
                    </SSText>
                  )}
                {amountIsEditable ? (
                  <SSTextInput
                    align="left"
                    value={
                      effectiveAmountInput
                        ? formatNumber(
                            Number.parseInt(effectiveAmountInput, 10)
                          )
                        : ''
                    }
                    onChangeText={handleAmountChange}
                    placeholder="0"
                    keyboardType="numeric"
                  />
                ) : (
                  <SSHStack gap="xs" style={styles.heroAmountRow}>
                    <SSAmountDisplay
                      privacyMode={privacyMode}
                      amount={amountSats}
                      decimals={0}
                      useZeroPadding={useZeroPadding}
                      currency={currencyUnit}
                      textSize="4xl"
                      unitSize="sm"
                      weight="ultralight"
                      letterSpacing={Typography.amountLetterSpacing.header}
                      noColor
                      showSign={false}
                    />
                  </SSHStack>
                )}
                {btcPrice > 0 && amountSats > 0 && (
                  <SSText color="muted" size={amountIsEditable ? 'sm' : 'md'}>
                    {privacyMode
                      ? `•••• ${fiatCurrency}`
                      : `${formatFiatPrice(amountSats, btcPrice)} ${fiatCurrency}`}
                  </SSText>
                )}
                <SSArkSpendableBalance
                  isError={isBalanceError}
                  onRetry={retryBalance}
                  privacyMode={privacyMode}
                  spendableSats={spendableSats}
                />
                {paymentCost.exceedsBalance && !sendMutation.isPending && (
                  <SSText size="xs" style={{ color: Colors.warning }}>
                    {t(
                      paymentCost.feeSats === undefined
                        ? 'ark.send.error.insufficientBalance'
                        : 'ark.send.error.insufficientBalanceWithFee'
                    )}
                  </SSText>
                )}
                {!lnurlAmountInRange &&
                  lnurlMinSats !== undefined &&
                  lnurlMaxSats !== undefined && (
                    <SSText size="xs" style={{ color: Colors.warning }}>
                      {t('ark.send.error.amountOutOfRange', {
                        max: formatNumber(lnurlMaxSats),
                        min: formatNumber(lnurlMinSats)
                      })}
                    </SSText>
                  )}
              </SSVStack>
              <ArkInvoiceStats
                btcPrice={btcPrice}
                fiatCurrency={fiatCurrency}
                onRetryFeeEstimate={handleRetryFeeEstimate}
                paymentCost={paymentCost}
                privacyMode={privacyMode}
              />
              {showCommentField &&
                (draft.kind !== 'lnurl' || (lnurlCommentAllowed ?? 0) > 0) && (
                  <SSVStack gap="xs">
                    <SSText color="muted" size="xs" uppercase>
                      {t('ark.send.comment')}
                    </SSText>
                    <SSTextInput
                      align="left"
                      value={comment}
                      onChangeText={setComment}
                      placeholder={t('ark.send.commentPlaceholder')}
                      maxLength={lnurlCommentAllowed}
                    />
                  </SSVStack>
                )}
              <SSHStack gap="sm" style={styles.actions}>
                <SSButton
                  label={t('common.cancel')}
                  onPress={() => router.back()}
                  variant="ghost"
                  style={styles.actionButton}
                  disabled={sendMutation.isPending}
                />
                <SSButton
                  label={t('ark.send.confirm')}
                  onPress={handleConfirm}
                  loading={sendMutation.isPending || paymentCost.isEstimating}
                  disabled={!canConfirm}
                  variant="secondary"
                  style={styles.actionButton}
                />
              </SSHStack>
            </>
          )}
        </SSVStack>
      </SSScrollView>
    </SSMainLayout>
  )
}

function destinationDisplay(
  draft: ArkDestinationDraft,
  privacyMode: boolean
): string {
  if (draft.kind === 'arkoor') {
    return truncateArkCounterparty(
      draft.address,
      ARK_CONFIRM_COUNTERPARTY_TRUNCATE_CHARS
    )
  }
  if (draft.kind === 'bolt11') {
    return formatArkInvoiceLabel(
      draft.invoice,
      ARK_CONFIRM_COUNTERPARTY_TRUNCATE_CHARS,
      privacyMode
    )
  }
  if (draft.kind === 'lnaddress') {
    return draft.address
  }
  if (draft.kind === 'onchain') {
    return truncateArkCounterparty(
      draft.address,
      ARK_CONFIRM_COUNTERPARTY_TRUNCATE_CHARS
    )
  }
  return truncateArkCounterparty(
    draft.lnurl,
    ARK_CONFIRM_COUNTERPARTY_TRUNCATE_CHARS
  )
}

function buildSendInput(
  draft: ArkDestinationDraft,
  amountSats: number,
  comment: string
): ArkSendInput {
  const trimmedComment = comment.trim()
  if (draft.kind === 'arkoor') {
    return { address: draft.address, amountSats, kind: 'arkoor' }
  }
  if (draft.kind === 'bolt11') {
    return {
      amountSats: draft.amountSatsFromInvoice ? undefined : amountSats,
      invoice: draft.invoice,
      kind: 'bolt11'
    }
  }
  if (draft.kind === 'lnaddress') {
    return {
      address: draft.address,
      amountSats,
      comment: trimmedComment || undefined,
      kind: 'lnaddress'
    }
  }
  if (draft.kind === 'onchain') {
    return { address: draft.address, amountSats, kind: 'onchain' }
  }
  return {
    amountSats,
    comment: trimmedComment || undefined,
    kind: 'lnurl',
    lnurl: draft.lnurl
  }
}

function successToastKey(outcome: ArkSendOutcome): string {
  if (outcome.kind === 'arkoor') {
    return 'ark.send.success.arkoor'
  }
  if (outcome.kind === 'onchain') {
    return 'ark.send.success.onchain'
  }
  return 'ark.send.success.lightning'
}

function destinationSource(draft: ArkDestinationDraft): string {
  if (draft.kind === 'arkoor') {
    return draft.address
  }
  if (draft.kind === 'bolt11') {
    return draft.invoice
  }
  if (draft.kind === 'lnaddress') {
    return draft.address
  }
  if (draft.kind === 'onchain') {
    return draft.address
  }
  return draft.lnurl
}
