import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

import SSRevealItem from '@/components/SSRevealItem'
import {
  DashboardLightContext,
  useDashboardLightField
} from '@/hooks/useDashboardLight'
import { useReveal } from '@/hooks/useReveal'
import type {
  DashboardLayoutBand,
  LayoutableWidget
} from '@/types/ui/dashboard'

const GRID_GAP = 10
const BAND_ENTER_DURATION_MS = 220
const BAND_STAGGER_MS = 35

type SSDashboardGridProps<T extends LayoutableWidget> = {
  bands: DashboardLayoutBand<T>[]
  layoutKey?: string
  renderWidget: (widget: T) => ReactNode
}

type BandProps = {
  children: ReactNode
  index: number
  style: StyleProp<ViewStyle>
}

function RevealBand({ children, index, style }: BandProps) {
  return (
    <SSRevealItem index={index} style={style}>
      {children}
    </SSRevealItem>
  )
}

function EnteringBand({ children, index, style }: BandProps) {
  return (
    <Animated.View
      entering={FadeInDown.duration(BAND_ENTER_DURATION_MS).delay(
        index * BAND_STAGGER_MS
      )}
      style={style}
    >
      {children}
    </Animated.View>
  )
}

function bandKey<T extends LayoutableWidget>(band: DashboardLayoutBand<T>) {
  if (band.kind === 'full') {
    return `full-${band.widget.id}`
  }
  return `pair-${band.left.id}-${band.right.id}`
}

function SSDashboardGrid<T extends LayoutableWidget>({
  bands,
  layoutKey = 'default',
  renderWidget
}: SSDashboardGridProps<T>) {
  const Band = useReveal() ? RevealBand : EnteringBand
  const {
    context: lightContext,
    onLayout: handleFieldLayout,
    setFieldNode
  } = useDashboardLightField()

  return (
    <DashboardLightContext value={lightContext}>
      <View
        ref={setFieldNode}
        onLayout={handleFieldLayout}
        style={styles.container}
      >
        {bands.map((band, bandIndex) => (
          <Band
            index={bandIndex}
            key={`${layoutKey}-${bandKey(band)}`}
            style={band.kind === 'full' ? styles.fullRow : styles.pairRow}
          >
            {band.kind === 'full' ? (
              renderWidget(band.widget)
            ) : (
              <>
                <View style={styles.equalColumn}>
                  {renderWidget(band.left)}
                </View>
                <View style={styles.equalColumn}>
                  {renderWidget(band.right)}
                </View>
              </>
            )}
          </Band>
        ))}
      </View>
    </DashboardLightContext>
  )
}

const styles = StyleSheet.create({
  container: {
    gap: GRID_GAP,
    width: '100%'
  },
  equalColumn: {
    flex: 1
  },
  fullRow: {
    width: '100%'
  },
  pairRow: {
    alignItems: 'stretch',
    flexDirection: 'row',
    gap: GRID_GAP
  }
})

export default SSDashboardGrid
