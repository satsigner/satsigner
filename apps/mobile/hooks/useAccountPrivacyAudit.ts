import { skipToken, useQuery } from '@tanstack/react-query'

import type { Account } from '@/types/models/Account'
import type { AccountPrivacyAudit } from '@/utils/privacy/walletAudit'
import {
  accountAuditFingerprint,
  auditAccount
} from '@/utils/privacy/walletAudit'

/**
 * Wallet-level privacy audit of an account. Computed on screen open, cached
 * per synced state so scrolling does not redo the work.
 */
export function useAccountPrivacyAudit(account: Account | undefined) {
  return useQuery<AccountPrivacyAudit>({
    enabled: Boolean(account),
    gcTime: ACCOUNT_AUDIT_GC_MS,
    queryFn: account ? () => auditAccount(account) : skipToken,
    queryKey: [
      'account-privacy-audit',
      account?.id,
      account ? accountAuditFingerprint(account) : ''
    ],
    staleTime: ACCOUNT_AUDIT_STALE_MS
  })
}

const ACCOUNT_AUDIT_STALE_MS = 60_000
const ACCOUNT_AUDIT_GC_MS = 5 * 60_000
