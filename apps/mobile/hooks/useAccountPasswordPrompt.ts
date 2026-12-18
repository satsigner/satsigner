import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { toast } from 'sonner-native'

import { useMountEffect } from '@/hooks/useMountEffect'
import { useNow } from '@/hooks/useNow'
import { t } from '@/locales'
import { useAuthStore } from '@/store/auth'
import type { Account, UnlockedSecret } from '@/types/models/Account'
import {
  submitAccountPassword,
  submitAccountVaultUnlock
} from '@/utils/accountPasswordUnlock'
import {
  formatPinLockoutRemaining,
  getPinLockoutRemainingMs
} from '@/utils/pinAttempts'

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

type PromptFailure =
  | { kind: 'wrong'; left?: number }
  | { kind: 'locked'; lockedUntil: number }
  | { kind: 'failed' }

type PromptState = {
  failure: PromptFailure | null
  /** When the failure came in, so a lockout counts down from then. */
  failedAtMs: number
  reason: string
  submitting: boolean
  visible: boolean
}

const CLOSED: PromptState = {
  failedAtMs: 0,
  failure: null,
  reason: '',
  submitting: false,
  visible: false
}

const ACCOUNT_LIST_ROUTE = '/signer/bitcoin/accountList'
const LOCKOUT_TICK_MS = 1000

function wrongPasswordMessage(left: number | undefined) {
  if (left === undefined) {
    return t('accountPassword.prompt.wrong')
  }
  return `${t('accountPassword.prompt.wrong')}\n${t(
    'accountPassword.prompt.triesLeft',
    { count: left }
  )}`
}

function lockedMessage(lockedUntil: number, nowMs: number) {
  const remainingMs = getPinLockoutRemainingMs(lockedUntil, nowMs)
  if (remainingMs === 0) {
    return ''
  }
  return t('accountPassword.prompt.locked', {
    time: formatPinLockoutRemaining(remainingMs)
  })
}

function failureMessage(failure: PromptFailure | null, nowMs: number) {
  if (!failure) {
    return ''
  }
  switch (failure.kind) {
    case 'wrong': {
      return wrongPasswordMessage(failure.left)
    }
    case 'locked': {
      return lockedMessage(failure.lockedUntil, nowMs)
    }
    case 'failed': {
      return t('accountPassword.prompt.failed')
    }
    default: {
      const _exhaustive: never = failure
      return _exhaustive
    }
  }
}

/**
 * One password prompt per request:
 * - `requestAccountSecrets`: unlocks key secrets for a single signing/export op.
 * - `requestAccountUnlock`: unlocks the account vault (data + keys) into session.
 */
function useAccountPasswordPrompt() {
  const [state, setState] = useState<PromptState>(CLOSED)
  const pending = useRef<PromptRequest | null>(null)
  const inFlight = useRef<PromptRequest | null>(null)
  const tickMs = useNow(
    LOCKOUT_TICK_MS,
    state.visible && state.failure?.kind === 'locked'
  )
  // The clock only ticks during a lockout, so its last reading can be older
  // than the failure that started one.
  const nowMs = Math.max(tickMs, state.failedAtMs)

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

  function close() {
    pending.current = null
    setState(CLOSED)
  }

  function showFailure(failure: PromptFailure) {
    const failedAtMs = Date.now()
    setState((current) => ({
      ...current,
      failedAtMs,
      failure,
      submitting: false
    }))
  }

  function leaveDeletedAccount() {
    cancelPending()
    toast.error(t('accountPassword.prompt.deleted'))
    router.replace(ACCOUNT_LIST_ROUTE)
  }

  async function submitVault(request: VaultPromptRequest, password: string) {
    const result = await submitAccountVaultUnlock(request.accountId, password)
    // The account is gone whether or not the prompt is still open.
    if (result.kind === 'deleted') {
      leaveDeletedAccount()
      return
    }
    // Cancelled or replaced (app lock included) while the key was derived.
    if (pending.current !== request) {
      return
    }
    if (result.kind === 'unlocked') {
      close()
      request.resolve(true)
      return
    }
    showFailure(result)
  }

  async function submitSecrets(
    request: SecretsPromptRequest,
    password: string
  ) {
    const result = await submitAccountPassword(request.account, password)
    if (result.kind === 'deleted') {
      leaveDeletedAccount()
      return
    }
    if (pending.current !== request) {
      return
    }
    if (result.kind === 'unlocked') {
      close()
      request.resolve(result.secrets)
      return
    }
    showFailure(result)
  }

  async function submit(password: string) {
    const request = pending.current
    // A ref, not state: two submits in one render must not both count.
    if (!request || inFlight.current === request) {
      return
    }
    inFlight.current = request
    setState((current) => ({ ...current, failure: null, submitting: true }))
    await submitRequest(request, password)
    if (inFlight.current === request) {
      inFlight.current = null
    }
  }

  // Never throws, so the caller can always release the request.
  async function submitRequest(request: PromptRequest, password: string) {
    // Async functions reject rather than throw, so this stays outside `try`.
    const submission =
      request.kind === 'vault'
        ? submitVault(request, password)
        : submitSecrets(request, password)
    try {
      await submission
    } catch {
      if (pending.current === request) {
        showFailure({ kind: 'failed' })
      }
    }
  }

  function cancel() {
    cancelPending()
  }

  return {
    cancel,
    prompt: {
      error: failureMessage(state.failure, nowMs),
      reason: state.reason,
      submitting: state.submitting,
      visible: state.visible
    },
    requestAccountSecrets,
    requestAccountUnlock,
    submit
  }
}

export { useAccountPasswordPrompt }
