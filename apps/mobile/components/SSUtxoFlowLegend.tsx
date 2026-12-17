import { StyleSheet, View } from 'react-native'

import {
  UTXO_FLOW_CHANGE_RING_WIDTH_PX,
  UTXO_FLOW_COLORS,
  UTXO_FLOW_LEGEND_SWATCH_PX
} from '@/constants/utxoFlow'
import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'

import SSText from './SSText'

const LEGEND_ITEMS = [
  { color: UTXO_FLOW_COLORS.unspent, labelKey: 'utxoFlow.legend.unspent' },
  { color: UTXO_FLOW_COLORS.spent, labelKey: 'utxoFlow.legend.spent' },
  { color: UTXO_FLOW_COLORS.external, labelKey: 'utxoFlow.legend.external' },
  {
    color: UTXO_FLOW_COLORS.changeLegend,
    isRing: true,
    labelKey: 'utxoFlow.legend.change'
  },
  { color: UTXO_FLOW_COLORS.tx, labelKey: 'utxoFlow.legend.tx' },
  { color: UTXO_FLOW_COLORS.mergeTx, labelKey: 'utxoFlow.legend.mergeTx' }
]

function SSUtxoFlowLegend() {
  return (
    <SSHStack gap="sm" style={styles.legend}>
      {LEGEND_ITEMS.map(({ color, isRing, labelKey }) => (
        <SSHStack key={labelKey} gap="xs">
          <View
            style={[
              styles.swatch,
              isRing
                ? {
                    borderColor: color,
                    borderWidth: UTXO_FLOW_CHANGE_RING_WIDTH_PX
                  }
                : { backgroundColor: color }
            ]}
          />
          <SSText size="xs" color="muted">
            {t(labelKey)}
          </SSText>
        </SSHStack>
      ))}
    </SSHStack>
  )
}

const styles = StyleSheet.create({
  legend: {
    flexWrap: 'wrap'
  },
  swatch: {
    borderRadius: UTXO_FLOW_LEGEND_SWATCH_PX / 2,
    height: UTXO_FLOW_LEGEND_SWATCH_PX,
    width: UTXO_FLOW_LEGEND_SWATCH_PX
  }
})

export default SSUtxoFlowLegend
