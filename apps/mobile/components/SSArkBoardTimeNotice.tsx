import SSNotice from '@/components/SSNotice'
import { t } from '@/locales'
import { formatPendingBoardMessage } from '@/utils/arkBoard'

type SSArkBoardTimeNoticeProps = {
  confirmationsTimeLabel?: string
  pending?: boolean
}

export default function SSArkBoardTimeNotice({
  confirmationsTimeLabel,
  pending
}: SSArkBoardTimeNoticeProps) {
  if (!pending && !confirmationsTimeLabel) {
    return null
  }
  const message = pending
    ? formatPendingBoardMessage(confirmationsTimeLabel)
    : t('ark.board.timeNotice', { time: confirmationsTimeLabel })
  return <SSNotice variant="pending" message={message} />
}
