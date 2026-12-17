import { scaleLinear } from 'd3-scale'
import { StyleSheet, View } from 'react-native'
import type { DimensionValue } from 'react-native'

import { Colors } from '@/styles'

type SSUtxoSizeMeterProps = {
  size: number
  largestSize: number
  selected: boolean
}

function SSUtxoSizeMeter({
  size,
  largestSize,
  selected
}: SSUtxoSizeMeterProps) {
  // Collapse the range of values for display so small and medium
  // UTXO sizes don't look so tiny compared to larger values
  const root = 2
  const expSize = size ** (1 / root)
  const largestExpSize = largestSize ** (1 / root)

  const minDisplayPercentage = 1
  const maxDisplayPercentage = 82
  const scale = scaleLinear(
    [0, 100],
    [minDisplayPercentage, maxDisplayPercentage]
  ).clamp(true)

  const percentage =
    size === 0 ? 0 : scale(Math.round((expSize / largestExpSize) * 100))
  const percentageText: DimensionValue = `${percentage}%`

  return (
    <View style={styles.containerBase}>
      <View style={styles.backgroundBarBase} />
      <View
        style={[
          styles.sizeBarBase,
          selected && styles.sizeBarSelected,
          { width: percentageText }
        ]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  backgroundBarBase: {
    backgroundColor: Colors.gray[850],
    height: 2
  },
  containerBase: {
    height: 2,
    position: 'absolute',
    width: '100%'
  },
  sizeBarBase: {
    backgroundColor: Colors.white,
    height: 2,
    left: 0,
    opacity: 0.3,
    position: 'absolute',
    top: 0
  },
  sizeBarSelected: {
    borderRadius: 1,
    height: 6,
    opacity: 1,
    top: -2
  }
})

export default SSUtxoSizeMeter
