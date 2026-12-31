import { Redirect, useLocalSearchParams } from 'expo-router'

import SSVerifyMessage from '@/components/SSVerifyMessage'
import { useAccount } from '@/hooks/useAccount'
import SSScrollView from '@/layouts/SSScrollView'
import type { AddrSearchParams } from '@/types/navigation/searchParams'

function AddressVerifyMessage() {
  const { id: accountId, addr } = useLocalSearchParams<AddrSearchParams>()

  const account = useAccount(accountId)
  const address = account?.addresses.find(({ address }) => address === addr)

  if (!account || !address || !addr) {
    return <Redirect href="/" />
  }

  return (
    <SSScrollView keyboardDismissMode="interactive">
      <SSVerifyMessage address={addr} network={account.network} />
    </SSScrollView>
  )
}

export default AddressVerifyMessage
