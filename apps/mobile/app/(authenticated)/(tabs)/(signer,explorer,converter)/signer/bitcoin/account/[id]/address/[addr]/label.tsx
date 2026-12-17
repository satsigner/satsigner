import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'
import { useShallow } from 'zustand/react/shallow'

import SSAddressDisplay from '@/components/SSAddressDisplay'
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
import type { Address } from '@/types/models/Address'
import type { AddrSearchParams } from '@/types/navigation/searchParams'

function AddressLabel() {
  const labelTags = useLabelTags()
  const { id: accountId, addr } = useLocalSearchParams<AddrSearchParams>()

  const { sendLabelsToNostr } = useNostrSync()

  const [address, setAddrLabel] = useAccountsStore(
    useShallow((state) => [
      state.accounts
        .find((account: Account) => account.id === accountId)
        ?.addresses.find((address: Address) => address.address === addr),
      state.setAddrLabel
    ])
  )

  function updateLabel(label: string) {
    const updatedAccount = setAddrLabel(accountId, addr, label)

    const singleLabelData: Label = {
      label,
      ref: addr,
      spendable: true,
      type: 'addr'
    }

    if (updatedAccount?.nostr?.autoSync) {
      sendLabelsToNostr(updatedAccount, singleLabelData)
    }
    router.back()
  }

  if (!address || !addr) {
    return <Redirect href="/" />
  }

  return (
    <SSScrollView keyboardDismissMode="interactive">
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('address.label.title')}</SSText>
          )
        }}
      />
      <SSVStack gap="none" style={{ padding: 20 }}>
        <SSVStack gap="none">
          <SSVStack>
            <SSText uppercase weight="bold">
              {t('bitcoin.address')}
            </SSText>
            <SSAddressDisplay address={addr} />
          </SSVStack>
        </SSVStack>
        <SSLabelInput
          {...labelTags}
          label={address.label}
          onUpdateLabel={updateLabel}
          onCancel={() => router.back()}
        />
      </SSVStack>
    </SSScrollView>
  )
}

export default AddressLabel
