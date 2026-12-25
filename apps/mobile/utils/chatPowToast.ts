import { toast } from 'sonner-native'

import { t } from '@/locales'
import type { ChatSendResult } from '@/utils/nostrChat'

function announceSentWithoutPow({ hasPow }: ChatSendResult) {
  if (!hasPow) {
    toast.info(t('nostrIdentity.chat.sentWithoutPow'))
  }
}

export { announceSentWithoutPow }
