import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { toast } from 'sonner-native'

import SSAmountDisplay from '@/components/SSAmountDisplay'
import SSArkSpendableBalance from '@/components/SSArkSpendableBalance'
import SSButton from '@/components/SSButton'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSText from '@/components/SSText'
import { PRIVACY_MASK } from '@/constants/privacy'
import { useArkFeeEstimate } from '@/hooks/useArkFeeEstimate'
import { useArkSpendableBalance } from '@/hooks/useArkSpendableBalance'
import { useArkWallet } from '@/hooks/useArkWallet'
import { useArkZapPay } from '@/hooks/useArkZapPay'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useArkStore } from '@/store/ark'
import { useZapFlowStore } from '@/store/zapFlow'
import { Colors, Sizes, Typography } from '@/styles'
import {
  getArkSendErrorMessage,
  isArkOutcomeUnknownError
} from '@/utils/arkError'
import { formatArkInvoiceLabel } from '@/utils/arkMovement'
import { resolveArkPaymentCost } from '@/utils/arkPaymentCost'
import type { ArkPaymentCostState } from '@/utils/arkPaymentCost'
import { getBolt11Network } from '@/utils/bolt11Network'
import { formatFiatPrice, formatNumber } from '@/utils/format'

const INVOICE_TRUNCATE_CHARS = 14

type PayInvoiceParams = {
  id: string
  invoice: string
  amountSats: string
}

export default function ArkPayInvoicePage() {
  const router = useRouter()
  const {
    id,
    invoice,
    amountSats: amountSatsParam
  } = useLocalSearchParams<PayInvoiceParams>()

  const amountSats = Number.parseInt(amountSatsParam ?? '0', 10) || 0

  const account = useArkStore((state) =>
    state.accounts.find((a) => a.id === id)
  )
  const walletQuery = useArkWallet(id)
  const {
    isError: isBalanceError,
    retry: retryBalance,
    spendableSats
  } = useArkSpendableBalance(id)
  const payMutation = useArkZapPay(id)

  const { btcPrice, currencyUnit, fiatCurrency, privacyMode, useZeroPadding } =
    useDisplayPreferences()

  const debouncedAmountSats = useDebouncedValue(amountSats)
  const feeEstimateQuery = useArkFeeEstimate({
    accountId: id,
    keepPrevious: true,
    request: { amountSats: debouncedAmountSats, kind: 'lightning' }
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

  const invoiceNetwork = invoice ? getBolt11Network(invoice) : null
  const networkValid =
    !invoice || !account ? true : invoiceNetwork === account.network

  const canConfirm =
    Boolean(invoice) &&
    paymentCost.canConfirm &&
    networkValid &&
    !payMutation.isPending &&
    !walletQuery.isPending

  function handleCancel() {
    if (invoice) {
      useZapFlowStore.getState().reportZapOutcome(invoice, 'cancelled')
    }
    router.back()
  }

  function handleRetryFeeEstimate() {
    void feeEstimateQuery.refetch()
  }

  function handleConfirm() {
    if (!invoice || amountSats <= 0) {
      return
    }
    payMutation.mutate(
      { amountSats, invoice },
      {
        onError: (error) => {
          toast.error(getArkSendErrorMessage(error))
          if (isArkOutcomeUnknownError(error)) {
            router.back()
          }
        },
        onSuccess: () => {
          router.back()
        }
      }
    )
  }

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => <SSText uppercase>{t('ark.pay.title')}</SSText>
        }}
      />
      <ScrollView>
        <SSVStack gap="lg" style={styles.container}>
          <SSVStack gap="xs">
            <SSText color="muted" size="xs" uppercase>
              {t('ark.send.amount')}
            </SSText>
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
            {btcPrice > 0 && amountSats > 0 && (
              <SSText color="muted" size="md">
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
            {paymentCost.exceedsBalance && !payMutation.isPending && (
              <SSText size="xs" style={{ color: Colors.warning }}>
                {t(
                  paymentCost.feeSats === undefined
                    ? 'ark.send.error.insufficientBalance'
                    : 'ark.send.error.insufficientBalanceWithFee'
                )}
              </SSText>
            )}
          </SSVStack>
          <SSVStack gap="xs">
            <SSText color="muted" size="xs" uppercase>
              {t('ark.pay.zapLabel')}
            </SSText>
            {invoice ? (
              <View style={styles.destinationBox}>
                <SSClipboardCopy text={invoice}>
                  <SSText color="muted" size="xs" style={styles.monospace}>
                    {formatArkInvoiceLabel(
                      invoice,
                      INVOICE_TRUNCATE_CHARS,
                      privacyMode
                    )}
                  </SSText>
                </SSClipboardCopy>
              </View>
            ) : (
              <SSText size="xs" style={{ color: Colors.warning }}>
                {t('ark.send.error.invalidDestination')}
              </SSText>
            )}
            {!networkValid && (
              <SSText size="xs" style={{ color: Colors.warning }}>
                {t('ark.send.error.addressNetworkMismatch')}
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
          <SSHStack gap="sm" style={styles.actions}>
            <SSButton
              label={t('common.cancel')}
              onPress={handleCancel}
              variant="ghost"
              style={styles.actionButton}
              disabled={payMutation.isPending}
            />
            <SSButton
              label={t('ark.pay.confirm')}
              onPress={handleConfirm}
              loading={
                payMutation.isPending ||
                walletQuery.isPending ||
                paymentCost.isEstimating
              }
              disabled={!canConfirm}
              variant="secondary"
              style={styles.actionButton}
            />
          </SSHStack>
        </SSVStack>
      </ScrollView>
    </SSMainLayout>
  )
}

type ArkInvoiceStatsProps = {
  btcPrice: number
  fiatCurrency: string
  onRetryFeeEstimate: () => void
  paymentCost: ArkPaymentCostState
  privacyMode: boolean
}

export function ArkInvoiceStats({
  btcPrice,
  fiatCurrency,
  onRetryFeeEstimate,
  paymentCost,
  privacyMode
}: ArkInvoiceStatsProps) {
  if (
    paymentCost.status === 'idle' ||
    paymentCost.status === 'balanceUnavailable'
  ) {
    return null
  }
  return (
    <SSVStack gap="sm" style={styles.statsSection}>
      <SSHStack justifyBetween style={styles.statRow}>
        <SSText color="muted" size="xs" uppercase>
          {t('ark.send.fee')}
        </SSText>
        {paymentCost.feeSats !== undefined ? (
          <SSText size="sm">
            {privacyMode ? PRIVACY_MASK : formatNumber(paymentCost.feeSats)}{' '}
            <SSText color="muted" size="xs">
              {t('bitcoin.sats')}
            </SSText>
          </SSText>
        ) : paymentCost.isEstimating ? (
          <SSHStack gap="xs" style={styles.estimatingRow}>
            <ActivityIndicator size="small" color={Colors.gray[400]} />
            <SSText color="muted" size="sm">
              {t('ark.send.feeEstimating')}
            </SSText>
          </SSHStack>
        ) : paymentCost.status === 'feeUnavailable' ? (
          <SSText
            size="sm"
            style={{ color: Colors.warning }}
            onPress={onRetryFeeEstimate}
          >
            {t('ark.send.feeUnavailable')}
          </SSText>
        ) : null}
      </SSHStack>
      {paymentCost.totalSats !== undefined && (
        <SSHStack justifyBetween style={styles.totalRow}>
          <SSText color="muted" size="xs" uppercase>
            {t('ark.send.total')}
          </SSText>
          <SSVStack gap="none" style={styles.totalRightColumn}>
            <SSText size="md" weight="medium">
              {privacyMode ? PRIVACY_MASK : formatNumber(paymentCost.totalSats)}{' '}
              <SSText color="muted" size="xs" weight="regular">
                {t('bitcoin.sats')}
              </SSText>
            </SSText>
            {btcPrice > 0 && (
              <SSText color="muted" size="xs">
                {privacyMode
                  ? `${PRIVACY_MASK} ${fiatCurrency}`
                  : `${formatFiatPrice(paymentCost.totalSats, btcPrice)} ${fiatCurrency}`}
              </SSText>
            )}
          </SSVStack>
        </SSHStack>
      )}
    </SSVStack>
  )
}

export const styles = StyleSheet.create({
  actionButton: {
    flex: 1
  },
  actions: {
    marginTop: 16
  },
  container: {
    paddingBottom: 60,
    paddingTop: 20
  },
  destinationBox: {
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[800],
    borderRadius: Sizes.panel.borderRadius,
    borderWidth: Sizes.panel.borderWidth,
    padding: 12
  },
  estimatingRow: {
    alignItems: 'center'
  },
  heroAmountRow: {
    alignItems: 'baseline'
  },
  monospace: {
    fontFamily: Typography.geistMonoRegular
  },
  statRow: {
    alignItems: 'center'
  },
  statsSection: {
    borderColor: Colors.gray[800],
    borderTopWidth: 1,
    paddingTop: 12
  },
  totalRightColumn: {
    alignItems: 'flex-end'
  },
  totalRow: {
    alignItems: 'flex-start',
    borderColor: Colors.gray[800],
    borderTopWidth: 1,
    paddingTop: 10
  }
})
