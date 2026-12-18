import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'
import { ScrollView } from 'react-native'
import { toast } from 'sonner-native'

import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import {
  getAccountPasswordSettingsError,
  useAccountPasswordSettings
} from '@/hooks/useAccountPasswordSettings'
import type { AccountPasswordMode } from '@/hooks/useAccountPasswordSettings'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t, tn as _tn } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { Colors } from '@/styles'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { canHaveAccountPassword } from '@/utils/accountPasswordEligibility'
import { ACCOUNT_PASSWORD_RULES } from '@/utils/accountPasswordRules'
import type { AccountPasswordRule } from '@/utils/accountPasswordRules'

const tn = _tn('accountPassword.settings')

const PROTECTED_MODES: AccountPasswordMode[] = ['change', 'remove']

function PasswordField({
  label,
  onChangeText,
  value
}: {
  label: string
  onChangeText: (value: string) => void
  value: string
}) {
  return (
    <SSVStack gap="xs">
      <SSText color="muted" size="sm" uppercase>
        {label}
      </SSText>
      <SSTextInput
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        onChangeText={onChangeText}
        secureTextEntry
        textContentType="password"
        value={value}
      />
    </SSVStack>
  )
}

function RuleList({ failures }: { failures: AccountPasswordRule[] }) {
  return (
    <SSVStack gap="xs">
      {ACCOUNT_PASSWORD_RULES.map((rule) => {
        const met = !failures.includes(rule)
        return (
          <SSText
            key={rule}
            size="sm"
            style={{ color: met ? Colors.success : Colors.gray[400] }}
          >
            {met ? '✓' : '·'} {tn(`rules.${rule}`)}
          </SSText>
        )
      })}
    </SSVStack>
  )
}

export default function AccountPasswordSettings() {
  const { id: accountId } = useLocalSearchParams<AccountSearchParams>()
  const account = useAccountsStore((state) =>
    state.accounts.find((a) => a.id === accountId)
  )
  const form = useAccountPasswordSettings(account)

  if (!account || !canHaveAccountPassword(account)) {
    return <Redirect href="/" />
  }

  async function handleSubmit() {
    const result = await form.submit()
    if (result.kind === 'saved') {
      toast.success(tn(`saved.${form.mode}`))
      router.back()
      return
    }
    const error = getAccountPasswordSettingsError(result, Date.now())
    if (error) {
      toast.error(error)
    }
    if (result.kind === 'deleted') {
      router.replace('/signer/bitcoin/accountList')
    }
  }

  const askCurrent = form.mode !== 'set'
  const askNext = form.mode !== 'remove'

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => <SSText uppercase>{tn('title')}</SSText>
        }}
      />
      <ScrollView keyboardShouldPersistTaps="handled">
        <SSVStack gap="lg" style={{ paddingVertical: 24 }}>
          <SSText color="muted">{tn('description')}</SSText>

          {account.passwordProtected && (
            <SSHStack gap="sm">
              {PROTECTED_MODES.map((mode) => (
                <SSButton
                  key={mode}
                  label={tn(`mode.${mode}`)}
                  onPress={() => form.setMode(mode)}
                  style={{ flex: 1 }}
                  variant={form.mode === mode ? 'secondary' : 'ghost'}
                />
              ))}
            </SSHStack>
          )}

          {askCurrent && (
            <PasswordField
              label={tn('current')}
              onChangeText={(value) => form.setField('current', value)}
              value={form.fields.current}
            />
          )}

          {askNext && (
            <>
              <PasswordField
                label={tn('new')}
                onChangeText={(value) => form.setField('next', value)}
                value={form.fields.next}
              />
              <RuleList failures={form.failures} />
              <PasswordField
                label={tn('confirm')}
                onChangeText={(value) => form.setField('confirmation', value)}
                value={form.fields.confirmation}
              />
            </>
          )}

          {form.mode === 'set' && (
            <SSCheckbox
              label={tn('noRecovery')}
              description={tn('noRecoveryDescription')}
              selected={form.fields.understood}
              onPress={() =>
                form.setField('understood', !form.fields.understood)
              }
            />
          )}

          {form.mode === 'remove' && (
            <SSText color="muted">{tn('removeDescription')}</SSText>
          )}

          {form.lockedMessage !== '' && (
            <SSText center style={{ color: Colors.error }}>
              {form.lockedMessage}
            </SSText>
          )}

          <SSVStack gap="sm">
            <SSButton
              disabled={!form.submittable}
              label={tn(`submit.${form.mode}`)}
              loading={form.saving}
              onPress={handleSubmit}
              variant={form.mode === 'remove' ? 'danger' : 'secondary'}
            />
            <SSButton
              label={t('common.cancel')}
              onPress={() => router.back()}
              variant="ghost"
            />
          </SSVStack>
        </SSVStack>
      </ScrollView>
    </SSMainLayout>
  )
}
