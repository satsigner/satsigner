import { Redirect, Stack, useLocalSearchParams } from 'expo-router'

import SSText from '@/components/SSText'
import SSVerifyMessage from '@/components/SSVerifyMessage'
import { useExplorerNetwork } from '@/hooks/useExplorerNetwork'
import SSScrollView from '@/layouts/SSScrollView'
import { t } from '@/locales'
import { resolveExplorerAddressParam } from '@/utils/parse'

function ExplorerAddressVerifyMessage() {
  const { address: addressParam } = useLocalSearchParams<{
    address: string
  }>()
  const resolvedAddress = resolveExplorerAddressParam(addressParam)
  const network = useExplorerNetwork()

  if (!resolvedAddress) {
    return (
      <Redirect href={{ params: { network }, pathname: '/explorer/address' }} />
    )
  }

  return (
    <SSScrollView keyboardDismissMode="interactive">
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('address.verifyMessage.title')}</SSText>
          )
        }}
      />
      <SSVerifyMessage address={resolvedAddress} network={network} />
    </SSScrollView>
  )
}

export default ExplorerAddressVerifyMessage
