import type { UseQueryResult } from '@tanstack/react-query'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { ScrollView, StyleSheet, View } from 'react-native'
import { toast } from 'sonner-native'

import SSAmountDisplay from '@/components/SSAmountDisplay'
import SSButton from '@/components/SSButton'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSText from '@/components/SSText'
import { PRIVACY_MASK } from '@/constants/privacy'
import { useArkBalance } from '@/hooks/useArkBalance'
import { useArkFeeEstimate } from '@/hooks/useArkFeeEstimate'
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
import type { ArkFeeEstimate } from '@/types/models/Ark'
import { formatArkInvoiceLabel } from '@/utils/arkMovement'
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
  const balanceQuery = useArkBalance(id)
  const payMutation = useArkZapPay(id)

  const { btcPrice, currencyUnit, fiatCurrency, privacyMode, useZeroPadding } =
    useDisplayPreferences()

  const debouncedAmountSats = useDebouncedValue(amountSats)
  const feeEstimateQuery = useArkFeeEstimate({
    accountId: id,
    keepPrevious: true,
    request: { amountSats: debouncedAmountSats, kind: 'lightning' }
  })

  const spendableSats = balanceQuery.data?.spendableSats ?? 0
  const feeSats = feeEstimateQuery.data?.feeSats
  const totalSats = feeSats !== undefined ? amountSats + feeSats : undefined
  const exceedsBalance =
    totalSats !== undefined
      ? totalSats > spendableSats
      : amountSats > spendableSats

  const invoiceNetwork = invoice ? getBolt11Network(invoice) : null
  const networkValid =
    !invoice || !account ? true : invoiceNetwork === account.network

  const canConfirm =
    Boolean(invoice) &&
    amountSats > 0 &&
    !exceedsBalance &&
    feeSats !== undefined &&
    networkValid &&
    !payMutation.isPending &&
    !walletQuery.isPending

  function handleCancel() {
    if (invoice) {
      useZapFlowStore.getState().reportZapOutcome(invoice, 'cancelled')
    }
    router.back()
  }

  function handleConfirm() {
    if (!invoice || amountSats <= 0) {
      return
    }
    payMutation.mutate(
      { amountSats, invoice },
      {
        onError: (error) => {
          const reason = error instanceof Error ? error.message : 'unknown'
          toast.error(`${t('ark.send.error.generic')}: ${reason}`)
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
            <SSText color="muted" size="xs">
              {t('ark.send.spendable', {
                amount: privacyMode ? '••••' : formatNumber(spendableSats)
              })}
            </SSText>
            {exceedsBalance && !payMutation.isPending && (
              <SSText size="xs" style={{ color: Colors.warning }}>
                {t(
                  feeSats === undefined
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
            amountSats={amountSats}
            totalSats={totalSats}
            btcPrice={btcPrice}
            fiatCurrency={fiatCurrency}
            feeSats={feeSats}
            feeEstimateQuery={feeEstimateQuery}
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
              loading={payMutation.isPending || walletQuery.isPending}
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
  amountSats: number
  btcPrice: number
  feeEstimateQuery: UseQueryResult<ArkFeeEstimate, Error>
  feeSats?: number
  fiatCurrency: string
  privacyMode: boolean
  totalSats?: number
}

export function ArkInvoiceStats({
  amountSats,
  totalSats,
  btcPrice,
  fiatCurrency,
  feeSats,
  feeEstimateQuery,
  privacyMode
}: ArkInvoiceStatsProps) {
  if (amountSats <= 0) {
    return null
  }
  return (
    <SSVStack gap="sm" style={styles.statsSection}>
      <SSHStack justifyBetween style={styles.statRow}>
        <SSText color="muted" size="xs" uppercase>
          {t('ark.send.fee')}
        </SSText>
        {feeSats !== undefined ? (
          <SSText size="sm">
            {privacyMode ? PRIVACY_MASK : formatNumber(feeSats)}{' '}
            <SSText color="muted" size="xs">
              {t('bitcoin.sats')}
            </SSText>
          </SSText>
        ) : feeEstimateQuery.isPending ? (
          <SSText color="muted" size="sm">
            {t('ark.send.feeEstimating')}
          </SSText>
        ) : feeEstimateQuery.error ? (
          <SSText
            size="sm"
            style={{ color: Colors.warning }}
            onPress={() => feeEstimateQuery.refetch()}
          >
            {t('ark.send.feeUnavailable')}
          </SSText>
        ) : null}
      </SSHStack>
      {totalSats !== undefined && (
        <SSHStack justifyBetween style={styles.totalRow}>
          <SSText color="muted" size="xs" uppercase>
            {t('ark.send.total')}
          </SSText>
          <SSVStack gap="none" style={styles.totalRightColumn}>
            <SSText size="md" weight="medium">
              {privacyMode ? PRIVACY_MASK : formatNumber(totalSats)}{' '}
              <SSText color="muted" size="xs" weight="regular">
                {t('bitcoin.sats')}
              </SSText>
            </SSText>
            {btcPrice > 0 && (
              <SSText color="muted" size="xs">
                {privacyMode
                  ? `${PRIVACY_MASK} ${fiatCurrency}`
                  : `${formatFiatPrice(totalSats, btcPrice)} ${fiatCurrency}`}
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
