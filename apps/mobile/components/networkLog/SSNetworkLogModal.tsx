import { StyleSheet } from 'react-native'

import SSModal from '@/components/SSModal'
import type { SSModalProps } from '@/components/SSModal'
import SSScrollView from '@/layouts/SSScrollView'
import { t } from '@/locales'

type SSNetworkLogModalProps = Pick<
  SSModalProps,
  'children' | 'compact' | 'fullOpacity' | 'onClose' | 'title' | 'visible'
>

/** Scrollable dialog of the network log page, with a close button. */
function SSNetworkLogModal({ children, ...props }: SSNetworkLogModalProps) {
  return (
    <SSModal {...props} label={t('common.close')}>
      <SSScrollView style={styles.scroll}>{children}</SSScrollView>
    </SSModal>
  )
}

const styles = StyleSheet.create({
  scroll: { alignSelf: 'stretch' }
})

export default SSNetworkLogModal
