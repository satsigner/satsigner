import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'
import { useShallow } from 'zustand/react/shallow'

import SSLabelInput from '@/components/SSLabelInput'
import SSText from '@/components/SSText'
import { useLabelTags } from '@/hooks/useLabelTags'
import useNostrSync from '@/hooks/useNostrSync'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import type { Label } from '@/types/bips/329'
import type { Account } from '@/types/models/Account'
import type { Transaction } from '@/types/models/Transaction'
import type { TxSearchParams } from '@/types/navigation/searchParams'

import { SSTxDetailsHeader } from '.'

function TransactionLabel() {
  const labelTags = useLabelTags()
  const { id: accountId, txid } = useLocalSearchParams<TxSearchParams>()

  const { sendLabelsToNostr } = useNostrSync()

  const [tx, setTxLabel] = useAccountsStore(
    useShallow((state) => [
      state.accounts
        .find((account: Account) => account.id === accountId)
        ?.transactions.find((tx: Transaction) => tx.id === txid),
      state.setTxLabel
    ])
  )

  function updateLabel(label: string) {
    const updatedAccount = setTxLabel(accountId, txid, label)

    const singleLabelData: Label = {
      label,
      ref: txid,
      spendable: true,
      type: 'tx'
    }

    if (updatedAccount?.nostr?.autoSync) {
      sendLabelsToNostr(updatedAccount, singleLabelData)
    }
    router.back()
  }

  if (!tx || !accountId) {
    return <Redirect href="/" />
  }

  return (
    <SSScrollView keyboardDismissMode="interactive">
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('transaction.edit.label.transaction')}</SSText>
          )
        }}
      />
      <SSVStack style={{ padding: 20 }}>
        <SSTxDetailsHeader tx={tx} />
        <SSLabelInput
          {...labelTags}
          label={tx.label || ''}
          onUpdateLabel={updateLabel}
          onCancel={() => router.back()}
        />
      </SSVStack>
    </SSScrollView>
  )
}

export default TransactionLabel
