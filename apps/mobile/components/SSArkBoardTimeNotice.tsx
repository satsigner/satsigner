import { StyleSheet } from 'react-native'

import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'

type SSArkBoardTimeNoticeProps = {
  confirmationsTimeLabel?: string
}

function SSArkBoardTimeNotice({
  confirmationsTimeLabel
}: SSArkBoardTimeNoticeProps) {
  if (!confirmationsTimeLabel) {
    return null
  }
  return (
    <SSText size="xs" style={styles.notice}>
      {t('ark.board.timeNotice', { time: confirmationsTimeLabel })}
    </SSText>
  )
}

const styles = StyleSheet.create({
  notice: {
    color: Colors.warning
  }
})

export default SSArkBoardTimeNotice
