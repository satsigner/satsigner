import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { toast } from 'sonner-native'

import { useMountEffect } from '@/hooks/useMountEffect'
import { t } from '@/locales'
import { useAuthStore } from '@/store/auth'
import type { Account, UnlockedSecret } from '@/types/models/Account'
import {
  submitAccountPassword,
  submitAccountVaultUnlock
} from '@/utils/accountPasswordUnlock'
import { formatPinLockoutRemaining } from '@/utils/pinAttempts'

type SecretsPromptRequest = {
  kind: 'secrets'
  account: Pick<Account, 'id' | 'keys'>
  reason: string
  resolve: (secrets: UnlockedSecret[] | null) => void
}

type VaultPromptRequest = {
  kind: 'vault'
  accountId: string
  reason: string
  resolve: (unlocked: boolean) => void
}

type PromptRequest = SecretsPromptRequest | VaultPromptRequest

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
 * One password prompt per request:
 * - `requestAccountSecrets`: unlocks key secrets for a single signing/export op.
 * - `requestAccountUnlock`: unlocks the account vault (data + keys) into session.
 */
function useAccountPasswordPrompt() {
  const [state, setState] = useState<PromptState>(CLOSED)
  const pending = useRef<PromptRequest | null>(null)

  function cancelPending() {
    const request = pending.current
    pending.current = null
    setState(CLOSED)
    if (!request) {
      return
    }
    if (request.kind === 'secrets') {
      request.resolve(null)
    } else {
      request.resolve(false)
    }
  }

  // An app lock cancels an open prompt, so nothing waits for a password
  // behind the lock screen.
  useMountEffect(() =>
    useAuthStore.subscribe((auth) => {
      if (auth.lockTriggered && pending.current) {
        cancelPending()
      }
    })
  )

  function requestAccountSecrets(
    account: Pick<Account, 'id' | 'keys'>,
    reason: string
  ): Promise<UnlockedSecret[] | null> {
    cancelPending()
    return new Promise((resolve) => {
      pending.current = { account, kind: 'secrets', reason, resolve }
      setState({ ...CLOSED, reason, visible: true })
    })
  }

  function requestAccountUnlock(
    accountId: string,
    reason: string
  ): Promise<boolean> {
    cancelPending()
    return new Promise((resolve) => {
      pending.current = { accountId, kind: 'vault', reason, resolve }
      setState({ ...CLOSED, reason, visible: true })
    })
  }

  async function submit(password: string) {
    const request = pending.current
    if (!request || state.submitting) {
      return
    }
    setState((current) => ({ ...current, error: '', submitting: true }))

    if (request.kind === 'vault') {
      const result = await submitAccountVaultUnlock(request.accountId, password)
      switch (result.kind) {
        case 'unlocked': {
          pending.current = null
          setState(CLOSED)
          request.resolve(true)
          return
        }
        case 'deleted': {
          cancelPending()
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

    const result = await submitAccountPassword(request.account, password)
    switch (result.kind) {
      case 'unlocked': {
        pending.current = null
        setState(CLOSED)
        request.resolve(result.secrets)
        return
      }
      case 'deleted': {
        cancelPending()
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
    cancelPending()
  }

  return {
    cancel,
    prompt: state,
    requestAccountSecrets,
    requestAccountUnlock,
    submit
  }
}

export { useAccountPasswordPrompt }
