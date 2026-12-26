import { StyleSheet, TextInput } from 'react-native'

import SSText from '@/components/SSText'
import { MILLISATS_PER_SAT } from '@/constants/btc'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Typography } from '@/styles'
import type { LNURLPayResponse } from '@/types/models/Lightning'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import { satsToFiat } from '@/utils/fiat'
import { formatNumber } from '@/utils/format'

type SSLNURLDetailsProps = Pick<
  DisplayPreferences,
  'btcPrice' | 'fiatEnabled'
> & {
  lnurlDetails: LNURLPayResponse | null
  isFetching: boolean
  showCommentInfo?: boolean
  amount: string
  onAmountChange: (amount: string) => void
  comment?: string
  onCommentChange?: (comment: string) => void
  inputStyles?: Record<string, unknown>
  fiatCurrency: string
  privacyMode?: boolean
}

function extractServiceName(metadata: string): string {
  try {
    const parsed = JSON.parse(metadata)
    if (Array.isArray(parsed) && parsed.length > 0) {
      const [firstEntry] = parsed
      if (Array.isArray(firstEntry) && firstEntry.length > 1) {
        return firstEntry[1] // Service name is usually the second element
      }
    }
    return 'Unknown Service'
  } catch {
    return 'Unknown Service'
  }
}

function SSLNURLDetails({
  lnurlDetails,
  isFetching,
  showCommentInfo = false,
  amount,
  onAmountChange,
  comment,
  onCommentChange,
  inputStyles,
  fiatCurrency,
  privacyMode = false,
  btcPrice,
  fiatEnabled
}: SSLNURLDetailsProps) {
  if (!lnurlDetails && !isFetching) {
    return null
  }

  const acceptsComment = Boolean(lnurlDetails?.commentAllowed)

  return (
    <SSVStack gap="sm" style={styles.lnurlDetails}>
      <SSText uppercase>{t('lightning.lnurlDetails.title')}</SSText>
      {isFetching ? (
        <SSHStack gap="sm" style={styles.loadingRow}>
          <SSText color="muted" size="sm">
            {t('lightning.lnurlDetails.loading')}
          </SSText>
        </SSHStack>
      ) : lnurlDetails ? (
        <>
          <SSHStack gap="xs" style={styles.detailRow}>
            <SSText color="muted" style={styles.detailLabel}>
              {t('lightning.lnurlDetails.service')}
            </SSText>
            <SSText style={styles.detailValue}>
              {extractServiceName(lnurlDetails.metadata)}
            </SSText>
          </SSHStack>
          <SSHStack gap="xs" style={styles.detailRow}>
            <SSText color="muted" style={styles.detailLabel}>
              {t('lightning.lnurlDetails.amountRange')}
            </SSText>
            <SSText style={styles.detailValue}>
              {privacyMode
                ? '•••• - •••• sats'
                : `${Math.ceil(lnurlDetails.minSendable / MILLISATS_PER_SAT)} - ${Math.floor(
                    lnurlDetails.maxSendable / MILLISATS_PER_SAT
                  )} sats`}
            </SSText>
          </SSHStack>
          {showCommentInfo && acceptsComment && (
            <SSHStack gap="xs" style={styles.detailRow}>
              <SSText color="muted" style={styles.detailLabel}>
                {t('lightning.lnurlDetails.commentAllowed')}
              </SSText>
              <SSText style={styles.detailValue}>
                {lnurlDetails.commentAllowed} characters
              </SSText>
            </SSHStack>
          )}
          <SSVStack gap="xs">
            <SSText color="muted">{t('lightning.amount')}</SSText>
            <TextInput
              style={[styles.input, inputStyles]}
              value={amount}
              onChangeText={onAmountChange}
              placeholder="Enter amount in sats"
              placeholderTextColor="#666"
              keyboardType="numeric"
              editable={!isFetching}
            />
            {amount && !Number.isNaN(Number(amount)) && (
              <SSHStack gap="xs" style={styles.fiatAmount}>
                <SSText color="muted" size="sm">
                  {privacyMode
                    ? `≈ •••• ${fiatCurrency}`
                    : `≈ ${formatNumber(
                        satsToFiat(Number(amount), btcPrice, fiatEnabled),
                        2
                      )} ${fiatCurrency}`}
                </SSText>
              </SSHStack>
            )}
          </SSVStack>
          {onCommentChange && acceptsComment && (
            <SSVStack gap="xs">
              <SSText color="muted">
                {t('lightning.lnurlDetails.comment')}
              </SSText>
              <TextInput
                style={[styles.input, inputStyles]}
                value={comment || ''}
                onChangeText={onCommentChange}
                placeholder={t('lightning.lnurlDetails.commentPlaceholder')}
                maxLength={lnurlDetails.commentAllowed}
                placeholderTextColor="#666"
                editable={!isFetching}
              />
            </SSVStack>
          )}
        </>
      ) : (
        <SSHStack gap="sm" style={styles.errorRow}>
          <SSText color="muted" size="sm">
            {t('lightning.lnurlDetails.error')}
          </SSText>
        </SSHStack>
      )}
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  detailLabel: {
    fontSize: 14,
    minWidth: 100
  },
  detailRow: {
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    justifyContent: 'space-between'
  },
  detailValue: {
    flex: 1,
    textAlign: 'right'
  },
  errorRow: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16
  },
  fiatAmount: {
    marginLeft: 4,
    marginTop: 4
  },
  input: {
    backgroundColor: '#242424',
    borderRadius: 3,
    color: 'white',
    fontFamily: Typography.geistRegular,
    fontSize: 16,
    padding: 12
  },
  lnurlDetails: {
    marginBottom: 16,
    marginTop: 16
  },
  loadingRow: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16
  }
})

export default SSLNURLDetails
