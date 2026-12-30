import { ElectrumUnreachableError } from '@/api/electrumReachability'
import { ElectrumUtxosRefusedError } from '@/api/electrumRefusal'
import { SYNC_FAILURE_TOAST_LIMIT } from '@/constants/sync'
import { MS_PER_MINUTE } from '@/constants/time'
import { t } from '@/locales'
import { SyncTimeoutError } from '@/services/syncQueue'
import { isRecord } from '@/utils/object'

export type SyncFailure = {
  accountName: string
  error: unknown
}

type ServerIssue = {
  kind: 'refused' | 'unreachable'
  server: string
}

type FailureCause = {
  key: string
  reason: string
  serverIssue?: ServerIssue
}

export type SyncFailureNotice = {
  reason: string
  serverIssue?: ServerIssue
} & (
  | { accountName: string; kind: 'account' }
  | { count: number; kind: 'accounts' }
)

// Electrum rejects with plain JSON-RPC error objects, not Error instances.
function errorReason(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (typeof error === 'string') {
    return error
  }
  if (isRecord(error) && typeof error.message === 'string') {
    return error.message
  }
  return t('account.sync.unknownError')
}

function failureCause(error: unknown): FailureCause {
  if (error instanceof ElectrumUnreachableError) {
    return {
      key: `unreachable:${error.server}`,
      reason: error.message,
      serverIssue: { kind: 'unreachable', server: error.server }
    }
  }
  if (error instanceof ElectrumUtxosRefusedError) {
    return {
      key: `refused:${error.server}`,
      reason: error.message,
      serverIssue: { kind: 'refused', server: error.server }
    }
  }
  if (error instanceof SyncTimeoutError) {
    const minutes = Math.round(error.timeoutMs / MS_PER_MINUTE)
    return {
      key: `stalled:${minutes}`,
      reason: t('account.sync.stalled', { minutes })
    }
  }
  const reason = errorReason(error)
  return { key: `error:${reason}`, reason }
}

/**
 * Groups sync failures by cause. A cause shared by more than
 * SYNC_FAILURE_TOAST_LIMIT accounts becomes one notice, since one dead server
 * fails every account that uses it; smaller groups keep a notice per account.
 */
export function summarizeSyncFailures(
  failures: SyncFailure[]
): SyncFailureNotice[] {
  const groups = new Map<
    string,
    { accountNames: string[]; cause: FailureCause }
  >()
  for (const { accountName, error } of failures) {
    const cause = failureCause(error)
    const group = groups.get(cause.key) ?? { accountNames: [], cause }
    if (!group.accountNames.includes(accountName)) {
      group.accountNames.push(accountName)
    }
    groups.set(cause.key, group)
  }
  return [...groups.values()].flatMap(
    ({ accountNames, cause }): SyncFailureNotice[] => {
      if (accountNames.length > SYNC_FAILURE_TOAST_LIMIT) {
        return [
          {
            count: accountNames.length,
            kind: 'accounts',
            reason: cause.reason,
            serverIssue: cause.serverIssue
          }
        ]
      }
      return accountNames.map((accountName) => ({
        accountName,
        kind: 'account',
        reason: cause.reason,
        serverIssue: cause.serverIssue
      }))
    }
  )
}
