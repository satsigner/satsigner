import { StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import SSButton from '@/components/SSButton'
import SSText from '@/components/SSText'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Layout } from '@/styles'

type SSServiceConnectBarProps = {
  onConnect: () => void
}

/** Offers to connect a service that manual connection mode keeps offline. */
function SSServiceConnectBar({ onConnect }: SSServiceConnectBarProps) {
  const insets = useSafeAreaInsets()
  return (
    <SSVStack gap="xs" style={[styles.bar, { paddingBottom: insets.bottom }]}>
      <SSText center color="muted" size="xs">
        {t('common.manualServiceNotice')}
      </SSText>
      <SSButton
        label={t('common.connectService')}
        onPress={onConnect}
        variant="outline"
      />
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: Colors.gray[950],
    paddingHorizontal: Layout.mainContainer.paddingHorizontal,
    paddingTop: Layout.vStack.gap.xs
  }
})

export default SSServiceConnectBar
