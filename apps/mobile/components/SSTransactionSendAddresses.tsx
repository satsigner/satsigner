import { StyleSheet } from 'react-native'

import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { Transaction } from '@/types/models/Transaction'
import type { CurrencyUnit } from '@/types/ui/displayPreferences'
import { getSendOutputs } from '@/utils/sendOutputs'

import SSAddressDisplay from './SSAddressDisplay'
import SSAmountDisplay from './SSAmountDisplay'
import SSText from './SSText'

type SSTransactionSendAddressesProps = {
  currencyUnit: CurrencyUnit
  internalAddresses: Set<string>
  ownAddresses: Set<string>
  privacyMode: boolean
  useZeroPadding: boolean
  vout: Transaction['vout']
}

function SSTransactionSendAddresses({
  currencyUnit,
  internalAddresses,
  ownAddresses,
  privacyMode,
  useZeroPadding,
  vout
}: SSTransactionSendAddressesProps) {
  const sendOutputs = getSendOutputs(vout, ownAddresses, internalAddresses)

  if (sendOutputs.length === 0) {
    return null
  }

  return (
    <SSVStack gap="xs" testID="transaction-send-addresses">
      <SSText color="muted" size="sm" uppercase>
        {sendOutputs.length === 1
          ? t('transaction.build.preview.sendAddress')
          : t('transaction.build.preview.sendAddresses')}
      </SSText>
      {sendOutputs.map((output) => (
        <SSVStack
          key={`${output.voutIndex}-${output.address}`}
          gap="xs"
          style={styles.card}
          testID={`transaction-send-address-${output.voutIndex}`}
        >
          <SSHStack justifyBetween style={styles.headerRow}>
            <SSHStack gap="xs" style={styles.labelRow}>
              {output.isSelfSend ? (
                <SSText color="muted" size="xs" uppercase>
                  {t('transaction.build.selfSend')}
                </SSText>
              ) : null}
              {output.label ? (
                <SSText
                  color="muted"
                  numberOfLines={1}
                  size="xs"
                  style={styles.labelText}
                >
                  {output.label}
                </SSText>
              ) : null}
            </SSHStack>
            <SSHStack gap="xxs" style={styles.amountRow}>
              <SSAmountDisplay
                amount={output.amount}
                currency={currencyUnit}
                privacyMode={privacyMode}
                textSize="sm"
                unitSize="xs"
                useZeroPadding={useZeroPadding}
              />
            </SSHStack>
          </SSHStack>
          <SSAddressDisplay address={output.address} size="sm" variant="bare" />
        </SSVStack>
      ))}
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  amountRow: {
    alignItems: 'baseline',
    flexShrink: 0
  },
  card: {
    backgroundColor: Colors.gray[900],
    borderRadius: 6,
    padding: 12
  },
  headerRow: {
    alignItems: 'center',
    width: '100%'
  },
  labelRow: {
    alignItems: 'center',
    flex: 1,
    minWidth: 0
  },
  labelText: {
    flexShrink: 1
  }
})

export default SSTransactionSendAddresses
