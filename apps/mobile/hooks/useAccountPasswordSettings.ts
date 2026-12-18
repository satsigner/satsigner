import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { useAccountPasswordLockout } from '@/hooks/useAccountPasswordLockout'
import { t } from '@/locales'
import type { Account } from '@/types/models/Account'
import {
  changeAccountPasswordFlow,
  protectAccountWithPassword,
  removeAccountPasswordFlow
} from '@/utils/accountPasswordFlow'
import {
  getAccountPasswordFailures,
  normalizeAccountPassword
} from '@/utils/accountPasswordRules'
import { checkAccountPassword } from '@/utils/accountPasswordUnlock'
import type { AccountPasswordRejection } from '@/utils/accountPasswordUnlock'
import { getPinLockoutRemainingMs } from '@/utils/pinAttempts'

type AccountPasswordMode = 'set' | 'change' | 'remove'

type AccountPasswordSettingsResult =
  | { kind: 'saved' }
  | { kind: 'failed' }
  | AccountPasswordRejection

const SAVED: AccountPasswordSettingsResult = { kind: 'saved' }
const FAILED: AccountPasswordSettingsResult = { kind: 'failed' }

type Fields = {
  confirmation: string
  current: string
  next: string
  understood: boolean
}

const EMPTY_FIELDS: Fields = {
  confirmation: '',
  current: '',
  next: '',
  understood: false
}

/** What to tell the user about a failed submit, or null for nothing. */
function getAccountPasswordSettingsError(
  result: Exclude<AccountPasswordSettingsResult, { kind: 'saved' }>,
  nowMs: number
): string | null {
  switch (result.kind) {
    case 'wrong': {
      const wrong = t('accountPassword.settings.wrongPassword')
      return result.left === undefined
        ? wrong
        : `${wrong}\n${t('accountPassword.prompt.triesLeft', { count: result.left })}`
    }
    // The form counts a running lockout down. One that ran out while the
    // password was checked leaves only that nothing changed.
    case 'locked': {
      return getPinLockoutRemainingMs(result.lockedUntil, nowMs) > 0
        ? null
        : t('accountPassword.settings.failed')
    }
    case 'deleted': {
      return t('accountPassword.prompt.deleted')
    }
    case 'failed': {
      return t('accountPassword.settings.failed')
    }
    default: {
      const _exhaustive: never = result
      return _exhaustive
    }
  }
}

function canSubmit(mode: AccountPasswordMode, fields: Fields): boolean {
  if (mode === 'remove') {
    return fields.current.length > 0
  }
  const nextIsValid = getAccountPasswordFailures(fields.next).length === 0
  const confirmed =
    normalizeAccountPassword(fields.next) ===
    normalizeAccountPassword(fields.confirmation)
  if (mode === 'set') {
    return nextIsValid && confirmed && fields.understood
  }
  return fields.current.length > 0 && nextIsValid && confirmed
}

async function runPasswordChange(
  account: Account,
  mode: AccountPasswordMode,
  fields: Fields
): Promise<AccountPasswordSettingsResult> {
  switch (mode) {
    case 'set': {
      await protectAccountWithPassword(account, fields.next)
      return SAVED
    }
    // The current password goes through the same tries and lockout as the
    // prompt, so this form is no way around them.
    case 'change': {
      const result = await checkAccountPassword(account.id, async () =>
        (await changeAccountPasswordFlow(account, fields.current, fields.next))
          ? SAVED
          : null
      )
      return result.kind === 'passed' ? result.value : result
    }
    case 'remove': {
      const result = await checkAccountPassword(account.id, async () =>
        (await removeAccountPasswordFlow(account, fields.current))
          ? SAVED
          : null
      )
      return result.kind === 'passed' ? result.value : result
    }
    default: {
      const _exhaustive: never = mode
      return _exhaustive
    }
  }
}

/** Form state and submit for the account password screen. */
function useAccountPasswordSettings(account: Account | undefined) {
  const initialMode: AccountPasswordMode = account?.passwordProtected
    ? 'change'
    : 'set'
  const [mode, setModeState] = useState<AccountPasswordMode>(initialMode)
  const [fields, setFields] = useState<Fields>(EMPTY_FIELDS)

  const mutation = useMutation({
    mutationFn: async (): Promise<AccountPasswordSettingsResult> => {
      if (!account) {
        return FAILED
      }
      try {
        return await runPasswordChange(account, mode, fields)
      } catch {
        return FAILED
      }
    },
    onSettled: () => setFields(EMPTY_FIELDS)
  })
  const lockout = useAccountPasswordLockout(account?.id, mutation.submittedAt)
  // Setting a first password checks none, so no lockout holds it back.
  const isHeldByLockout = mode !== 'set' && lockout.locked

  function setMode(next: AccountPasswordMode) {
    setModeState(next)
    setFields(EMPTY_FIELDS)
    mutation.reset()
  }

  function setField<K extends keyof Fields>(field: K, value: Fields[K]) {
    setFields((current) => ({ ...current, [field]: value }))
  }

  return {
    failures: getAccountPasswordFailures(fields.next),
    fields,
    lockedMessage: isHeldByLockout ? lockout.message : '',
    mode,
    result: mutation.data,
    saving: mutation.isPending,
    setField,
    setMode,
    submit: () => mutation.mutateAsync(),
    submittable:
      canSubmit(mode, fields) && !mutation.isPending && !isHeldByLockout
  }
}

export {
  type AccountPasswordMode,
  type AccountPasswordSettingsResult,
  getAccountPasswordSettingsError,
  useAccountPasswordSettings
}
