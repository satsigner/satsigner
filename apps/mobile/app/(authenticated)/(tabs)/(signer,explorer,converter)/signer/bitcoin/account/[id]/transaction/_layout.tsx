import { Slot, Stack, useLocalSearchParams } from 'expo-router'

import { SSIconEyeOn } from '@/components/icons'
import SSText from '@/components/SSText'
import { useAccount } from '@/hooks/useAccount'
import SSHStack from '@/layouts/SSHStack'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { firstParam } from '@/utils/searchParams'

export default function TransactionLayout() {
  const params = useLocalSearchParams<AccountSearchParams>()
  const id = firstParam(params.id)

  const account = useAccount(id)

  if (!account) {
    return <Slot />
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => (
            <SSHStack gap="sm">
              <SSText uppercase>{account.name}</SSText>
              {account.policyType === 'watchonly' ? (
                <SSIconEyeOn stroke="#fff" height={16} width={16} />
              ) : null}
            </SSHStack>
          )
        }}
      />
      <Slot />
    </>
  )
}
