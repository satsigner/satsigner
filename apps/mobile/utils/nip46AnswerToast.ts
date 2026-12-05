import { toast } from 'sonner-native'

import type { Nip46AnswerResult } from '@/hooks/useNip46SessionManager'
import { t } from '@/locales'

function announceNip46Answer(result: Nip46AnswerResult, sentMessage: string) {
  if (result === 'sent') {
    toast.success(sentMessage)
  }
  if (result === 'failed') {
    toast.error(t('nip46.responseFailed'))
  }
}

export { announceNip46Answer }
