import { Slot, Stack, useLocalSearchParams, useSegments } from 'expo-router'

import { SSIconEyeOn } from '@/components/icons'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import type { AccountSearchParams } from '@/types/navigation/searchParams'

// The children render inside this layout's Slot, so their own Stack.Screen
// options never reach the header: the layout picks the title for them.
const SCREEN_TITLE_KEYS = new Map([
  ['label', 'address.label.title'],
  ['signMessage', 'address.signMessage.title'],
  ['verifyMessage', 'address.verifyMessage.title']
])

function resolveParamId(id: string | string[] | undefined): string | undefined {
  if (Array.isArray(id)) {
    return id[0]
  }
  return id
}

export default function AddressLayout() {
  const params = useLocalSearchParams<AccountSearchParams>()
  const id = resolveParamId(params.id)
  const screenTitleKey = SCREEN_TITLE_KEYS.get(useSegments().at(-1) ?? '')

  const account = useAccountsStore((state) =>
    id ? state.accounts.find((entry) => entry.id === id) : undefined
  )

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
