import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { toast } from 'sonner-native'

import { useMountEffect } from '@/hooks/useMountEffect'
import { t } from '@/locales'
import { useAuthStore } from '@/store/auth'
import type { Account, UnlockedSecret } from '@/types/models/Account'
import { submitAccountPassword } from '@/utils/accountPasswordUnlock'
import { formatPinLockoutRemaining } from '@/utils/pinAttempts'

type PromptRequest = {
  account: Pick<Account, 'id' | 'keys'>
  reason: string
  resolve: (secrets: UnlockedSecret[] | null) => void
}

type PromptState = {
  error: string
  reason: string
  submitting: boolean
  visible: boolean
}

const CLOSED: PromptState = {
  error: '',
  reason: '',
  submitting: false,
  visible: false
}

function wrongPasswordMessage(left: number | undefined) {
  if (left === undefined) {
    return t('accountPassword.prompt.wrong')
  }
  return `${t('accountPassword.prompt.wrong')}\n${t(
    'accountPassword.prompt.triesLeft',
    { count: left }
  )}`
}

/**
 * One password prompt per request: `requestAccountSecrets` resolves with the
 * unlocked secrets, or null when the user cancels. Nothing is kept after it
 * resolves, so every signature asks again.
 */
function useAccountPasswordPrompt() {
  const [state, setState] = useState<PromptState>(CLOSED)
  const pending = useRef<PromptRequest | null>(null)

  function settle(secrets: UnlockedSecret[] | null) {
    const request = pending.current
    pending.current = null
    setState(CLOSED)
    request?.resolve(secrets)
  }

  // An app lock cancels an open prompt, so nothing waits for a password
  // behind the lock screen.
  useMountEffect(() =>
    useAuthStore.subscribe((auth) => {
      if (auth.lockTriggered && pending.current) {
        settle(null)
      }
    })
  )

  function requestAccountSecrets(
    account: Pick<Account, 'id' | 'keys'>,
    reason: string
  ): Promise<UnlockedSecret[] | null> {
    pending.current?.resolve(null)
    return new Promise((resolve) => {
      pending.current = { account, reason, resolve }
      setState({ ...CLOSED, reason, visible: true })
    })
  }

  async function submit(password: string) {
    const request = pending.current
    if (!request || state.submitting) {
      return
    }
    setState((current) => ({ ...current, error: '', submitting: true }))
    const result = await submitAccountPassword(request.account, password)
    switch (result.kind) {
      case 'unlocked': {
        settle(result.secrets)
        return
      }
      case 'deleted': {
        settle(null)
        toast.error(t('accountPassword.prompt.deleted'))
        router.replace('/signer/bitcoin/accountList')
        return
      }
      case 'locked': {
        setState((current) => ({
          ...current,
          error: t('accountPassword.prompt.locked', {
            time: formatPinLockoutRemaining(result.remainingMs)
          }),
          submitting: false
        }))
        return
      }
      case 'wrong': {
        setState((current) => ({
          ...current,
          error: wrongPasswordMessage(result.left),
          submitting: false
        }))
        return
      }
      default: {
        const _exhaustive: never = result
        return _exhaustive
      }
    }
  }

  function cancel() {
    settle(null)
  }

  return {
    cancel,
    prompt: state,
    requestAccountSecrets,
    submit
  }
}

export { useAccountPasswordPrompt }
