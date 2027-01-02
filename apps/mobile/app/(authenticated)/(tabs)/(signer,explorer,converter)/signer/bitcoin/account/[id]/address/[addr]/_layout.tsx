import { Slot, Stack, useLocalSearchParams, useSegments } from 'expo-router'

import { SSIconEyeOn } from '@/components/icons'
import SSText from '@/components/SSText'
import { useAccount } from '@/hooks/useAccount'
import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { firstParam } from '@/utils/searchParams'

// The children render inside this layout's Slot, so their own Stack.Screen
// options never reach the header: the layout picks the title for them.
const SCREEN_TITLE_KEYS = new Map([
  ['label', 'address.label.title'],
  ['signMessage', 'address.signMessage.title'],
  ['verifyMessage', 'address.verifyMessage.title']
])

export default function AddressLayout() {
  const params = useLocalSearchParams<AccountSearchParams>()
  const id = firstParam(params.id)
  const screenTitleKey = SCREEN_TITLE_KEYS.get(useSegments().at(-1) ?? '')

  const account = useAccount(id)

  if (!account) {
    return <Slot />
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () =>
            screenTitleKey ? (
              <SSText uppercase>{t(screenTitleKey)}</SSText>
            ) : (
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
