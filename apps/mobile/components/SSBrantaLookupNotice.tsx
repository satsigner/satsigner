import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { BrantaLookupNotice } from '@/types/models/Branta'

const DANGER_NOTICES = new Set<BrantaLookupNotice>(['mismatch', 'tampered'])

type SSBrantaLookupNoticeProps = {
  notice: BrantaLookupNotice | null
}

function SSBrantaLookupNotice({ notice }: SSBrantaLookupNoticeProps) {
  if (!notice) {
    return null
  }

  const message = {
    incomplete: t('settings.branta.incomplete'),
    mismatch: t('settings.branta.mismatch'),
    tampered: t('settings.branta.tampered'),
    unavailable: t('settings.branta.unavailable')
  }[notice]

  return (
    <SSText
      size="xs"
      style={{
        color: DANGER_NOTICES.has(notice) ? Colors.error : Colors.warning
      }}
    >
      {message}
    </SSText>
  )
}

export default SSBrantaLookupNotice
