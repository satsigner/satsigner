import type { StyleProp, ViewStyle } from 'react-native'

import SSButton from '@/components/SSButton'
import { useAutoConnection } from '@/hooks/useAutoConnection'
import { t } from '@/locales'
import type { Network } from '@/types/settings/blockchain'

type SSManualFetchButtonProps = {
  loading: boolean
  network?: Network
  onPress: () => void
  style?: StyleProp<ViewStyle>
}

/** Fetches what manual connection mode does not load. Hidden in auto mode. */
function SSManualFetchButton({
  loading,
  network,
  onPress,
  style
}: SSManualFetchButtonProps) {
  const isAuto = useAutoConnection(network)
  if (isAuto) {
    return null
  }
  return (
    <SSButton
      label={t('common.fetchNetworkData')}
      loading={loading}
      onPress={onPress}
      style={style}
      variant="outline"
    />
  )
}

export default SSManualFetchButton
