import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'

import SSLabelInput from '@/components/SSLabelInput'
import SSText from '@/components/SSText'
import useGetAccountTransactionOutput from '@/hooks/useGetAccountTransactionOutput'
import { useLabelTags } from '@/hooks/useLabelTags'
import useNostrSync from '@/hooks/useNostrSync'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import type { Label } from '@/types/bips/329'
import type { UtxoSearchParams } from '@/types/navigation/searchParams'

function UtxoLabel() {
  const labelTags = useLabelTags()
  const { id: accountId, txid, vout } = useLocalSearchParams<UtxoSearchParams>()

  const setUtxoLabel = useAccountsStore((state) => state.setUtxoLabel)
  const utxo = useGetAccountTransactionOutput(accountId, txid, Number(vout))
  const { sendLabelsToNostr } = useNostrSync()

  function updateLabel(label: string) {
    const updatedAccount = setUtxoLabel(accountId, txid, Number(vout), label)

    const singleLabelData: Label = {
      label,
      ref: `${txid}:${vout}`,
      spendable: true,
      type: 'output'
    }

    if (updatedAccount?.nostr?.autoSync) {
      sendLabelsToNostr(updatedAccount, singleLabelData)
    }
    router.back()
  }

  if (!utxo || !txid || !accountId || !vout) {
    return <Redirect href="/" />
  }

  return (
    <SSScrollView keyboardDismissMode="interactive">
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('transaction.edit.label.utxo')}</SSText>
          )
        }}
      />
      <SSVStack gap="none" style={{ padding: 20 }}>
        <SSVStack gap="sm">
          <SSVStack gap="none">
            <SSText uppercase>{t('transaction.txid')}</SSText>
            <SSText color="muted">{txid}</SSText>
          </SSVStack>
          <SSVStack gap="none">
            <SSText uppercase>{t('utxo.vout')}</SSText>
            <SSText color="muted">{vout}</SSText>
          </SSVStack>
        </SSVStack>
        <SSLabelInput
          {...labelTags}
          label={utxo.label || ''}
          onUpdateLabel={updateLabel}
          onCancel={() => router.back()}
        />
      </SSVStack>
    </SSScrollView>
  )
}

export default UtxoLabel
