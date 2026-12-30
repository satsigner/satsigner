import { toast } from 'sonner-native'

import {
  BACKUP_KEY_MISSING_DATA_ERROR,
  RESTORE_ROLLBACK_INCOMPLETE_TOAST_DURATION_MS
} from '@/constants/backup'
import { t } from '@/locales'
import type { RecoverResult } from '@/utils/recoverBackup'

export function showRecoverResultToast(result: RecoverResult): void {
  if (result.success) {
    toast.success(t('settings.developer.recoverSuccess'))
    return
  }
  if (result.rollbackIncomplete) {
    toast.error(t('settings.developer.recoverRollbackIncomplete'), {
      duration: RESTORE_ROLLBACK_INCOMPLETE_TOAST_DURATION_MS
    })
    return
  }
  if (result.error === BACKUP_KEY_MISSING_DATA_ERROR) {
    toast.error(t('settings.developer.recoverKeyMissing'))
    return
  }
  toast.error(t('settings.developer.recoverOverwriteError'))
}
