import { StyleSheet } from 'react-native'

import SSText from '@/components/SSText'
import SSTransactionTypeIcon from '@/components/SSTransactionTypeIcon'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import type { EcashTransaction } from '@/types/models/Ecash'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import { formatFiatPrice } from '@/utils/format'

import SSAmountDisplay from './SSAmountDisplay'
import SSPressable from './SSPressable'
import SSTimeAgoText from './SSTimeAgoText'

type SSEcashTransactionCardProps = Pick<
  DisplayPreferences,
  | 'btcPrice'
  | 'currencyUnit'
  | 'fiatCurrency'
  | 'privacyMode'
  | 'useZeroPadding'
> & {
  transaction: EcashTransaction
  mintLabel: string
  onPress: () => void
}

const AMOUNT_TEXT_SIZE = 'xl'

function getTransactionIcon(type: EcashTransaction['type']) {
  switch (type) {
    case 'send': {
      return <SSTransactionTypeIcon type="send" textSize={AMOUNT_TEXT_SIZE} />
    }
    case 'receive': {
      return (
        <SSTransactionTypeIcon type="receive" textSize={AMOUNT_TEXT_SIZE} />
      )
    }
    case 'mint': {
      return (
        <SSTransactionTypeIcon
          type="receive"
          textSize={AMOUNT_TEXT_SIZE}
          lightning
        />
      )
    }
    case 'melt': {
      return (
        <SSTransactionTypeIcon
          type="send"
          textSize={AMOUNT_TEXT_SIZE}
          lightning
        />
      )
    }
    default: {
      return <SSText size="2xl">•</SSText>
    }
  }
}

function SSEcashTransactionCard({
  transaction,
  mintLabel,
  onPress,
  btcPrice,
  currencyUnit,
  fiatCurrency,
  privacyMode,
  useZeroPadding
}: SSEcashTransactionCardProps) {
  const priceDisplay =
    btcPrice && !privacyMode
      ? `${formatFiatPrice(transaction.amount, btcPrice)} ${fiatCurrency}`
      : btcPrice && privacyMode
        ? `•••• ${fiatCurrency}`
        : ''

  function getStatusColor(status: EcashTransaction['status']) {
    switch (status) {
      case 'pending': {
        return Colors.warning
      }
      case 'completed': {
        return Colors.softBarGreen
      }
      case 'failed':
      case 'expired': {
        return Colors.error
      }
      case 'settled': {
        return Colors.softBarRed
      }
      default: {
        return Colors.gray[700]
      }
    }
  }

  function getStatusLabel(status: EcashTransaction['status']) {
    switch (status) {
      case 'pending': {
        return t('ecash.quote.pending')
      }
      case 'completed': {
        return t('ecash.quote.completed')
      }
      case 'failed': {
        return t('ecash.quote.failed')
      }
      case 'expired': {
        return t('ecash.quote.expired')
      }
      case 'settled': {
        return t('ecash.quote.settled')
      }
      default: {
        return String(status).toUpperCase()
      }
    }
  }

  function getTokenStatusColor(tokenStatus: EcashTransaction['tokenStatus']) {
    switch (tokenStatus) {
      case 'unspent': {
        return Colors.error
      }
      case 'spent': {
        return Colors.softBarRed
      }
      case 'invalid': {
        return Colors.error
      }
      case 'pending': {
        return Colors.warning
      }
      default: {
        return Colors.white
      }
    }
  }

  return (
    <SSPressable onPress={onPress} activeOpacity={0.7}>
      <SSVStack style={styles.container} gap="none">
        <SSHStack justifyBetween style={{ alignItems: 'center' }}>
          <SSTimeAgoText date={new Date(transaction.timestamp)} size="xs" />
          <SSHStack gap="xs" style={{ alignItems: 'center' }}>
            {transaction.status && (
              <SSText
                uppercase
                size="xs"
                style={{
                  color: getStatusColor(transaction.status)
                }}
              >
                {getStatusLabel(transaction.status)}
              </SSText>
            )}
            {transaction.type === 'send' && (
              <SSHStack gap="xs" style={{ alignItems: 'center' }}>
                <SSText
                  uppercase
                  size="xs"
                  style={{
                    color: transaction.tokenStatus
                      ? getTokenStatusColor(transaction.tokenStatus)
                      : Colors.white
                  }}
                >
                  {transaction.tokenStatus
                    ? transaction.tokenStatus.toUpperCase()
                    : 'Unknown'}
                </SSText>
              </SSHStack>
            )}
          </SSHStack>
        </SSHStack>

        <SSVStack gap="none" style={{ marginTop: 5 }}>
          <SSHStack
            style={{
              alignItems: 'flex-end',
              justifyContent: 'space-between'
            }}
          >
            <SSHStack
              gap="sm"
              style={{
                alignItems: 'center'
              }}
            >
              {getTransactionIcon(transaction.type)}
              <SSHStack
                gap="xs"
                style={{
                  alignItems: 'flex-end'
                }}
              >
                <SSAmountDisplay
                  privacyMode={privacyMode}
                  amount={transaction.amount}
                  decimals={0}
                  useZeroPadding={useZeroPadding}
                  currency={currencyUnit}
                  type={
                    transaction.type === 'mint'
                      ? 'receive'
                      : transaction.type === 'melt'
                        ? 'send'
                        : transaction.type
                  }
                  textSize={AMOUNT_TEXT_SIZE}
                  noColor={false}
                  weight="light"
                  letterSpacing={Typography.amountLetterSpacing.card}
                  unitStyle={styles.unit}
                />
              </SSHStack>
            </SSHStack>
          </SSHStack>
          {priceDisplay !== '' && (
            <SSHStack justifyBetween>
              <SSHStack
                gap="xs"
                style={{
                  height: 14
                }}
              >
                <SSText style={{ color: Colors.gray[400] }} size="xs">
                  {priceDisplay}
                </SSText>
              </SSHStack>
            </SSHStack>
          )}
        </SSVStack>

        <SSHStack justifyBetween style={{ alignItems: 'center' }}>
          {transaction.label || transaction.memo ? (
            <SSText
              size="xs"
              style={{ flex: 1, textAlign: 'left' }}
              numberOfLines={1}
            >
              {transaction.label || transaction.memo}
            </SSText>
          ) : (
            <SSText size="xs" />
          )}
          <SSText
            size="xs"
            numberOfLines={1}
            style={{
              color: Colors.gray[500],
              flexShrink: 1,
              maxWidth: '60%',
              textAlign: 'right'
            }}
          >
            {mintLabel}
          </SSText>
        </SSHStack>
      </SSVStack>
    </SSPressable>
  )
}

const styles = StyleSheet.create({
  container: {
    borderColor: Colors.gray[800],
    borderTopWidth: 1,
    paddingBottom: 2,
    paddingHorizontal: 0,
    paddingTop: 4
  },
  unit: {
    marginBottom: -2
  }
})

export default SSEcashTransactionCard
