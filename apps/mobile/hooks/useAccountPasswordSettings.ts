import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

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

type AccountPasswordMode = 'set' | 'change' | 'remove'

type AccountPasswordSettingsResult = 'saved' | 'wrongPassword' | 'failed'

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
      return 'saved'
    }
    case 'change': {
      const changed = await changeAccountPasswordFlow(
        account,
        fields.current,
        fields.next
      )
      return changed ? 'saved' : 'wrongPassword'
    }
    case 'remove': {
      const removed = await removeAccountPasswordFlow(account, fields.current)
      return removed ? 'saved' : 'wrongPassword'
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
        return 'failed'
      }
      try {
        return await runPasswordChange(account, mode, fields)
      } catch {
        return 'failed'
      }
    },
    onSettled: () => setFields(EMPTY_FIELDS)
  })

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
    mode,
    result: mutation.data,
    saving: mutation.isPending,
    setField,
    setMode,
    submit: () => mutation.mutateAsync(),
    submittable: canSubmit(mode, fields) && !mutation.isPending
  }
}

export {
  type AccountPasswordMode,
  type AccountPasswordSettingsResult,
  useAccountPasswordSettings
}
