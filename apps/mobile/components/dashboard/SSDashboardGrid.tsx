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

function bandKey<T extends LayoutableWidget>(
  band: DashboardLayoutBand<T>,
  bandIndex: number
) {
  if (band.kind === 'full') {
    return `full-${band.widget.id}`
  }
  if (band.kind === 'asymmetric') {
    return `asym-${band.hero.id}`
  }
  if (band.kind === 'pair') {
    return `pair-${band.left.id}-${band.right.id}`
  }
  return `masonry-${bandIndex}`
}

function bandStyle<T extends LayoutableWidget>(band: DashboardLayoutBand<T>) {
  if (band.kind === 'full') {
    return styles.fullRow
  }
  if (band.kind === 'asymmetric') {
    return styles.asymmetricRow
  }
  if (band.kind === 'pair') {
    return styles.pairRow
  }
  return styles.masonryRow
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

  function renderBandContent(band: DashboardLayoutBand<T>) {
    if (band.kind === 'full') {
      return renderWidget(band.widget)
    }

    if (band.kind === 'asymmetric') {
      return (
        <>
          <View style={styles.heroColumn}>{renderWidget(band.hero)}</View>
          <View style={styles.companionColumn}>
            <View style={styles.companionCell}>
              {renderWidget(band.companions[0])}
            </View>
            <View style={styles.companionCell}>
              {renderWidget(band.companions[1])}
            </View>
          </View>
        </>
      )
    }

    if (band.kind === 'pair') {
      return (
        <>
          <View style={styles.equalColumn}>{renderWidget(band.left)}</View>
          <View style={styles.equalColumn}>{renderWidget(band.right)}</View>
        </>
      )
    }

    return (
      <>
        <View style={styles.masonryColumn}>
          {band.left.map((item) => (
            <View key={`${layoutKey}-${item.id}`}>{renderWidget(item)}</View>
          ))}
        </View>
        <View style={styles.masonryColumn}>
          {band.right.map((item) => (
            <View key={`${layoutKey}-${item.id}`}>{renderWidget(item)}</View>
          ))}
        </View>
      </>
    )
  }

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
            key={`${layoutKey}-${bandKey(band, bandIndex)}`}
            style={bandStyle(band)}
          >
            {renderBandContent(band)}
          </Band>
        ))}
      </View>
    </DashboardLightContext>
  )
}

const styles = StyleSheet.create({
  asymmetricRow: {
    flexDirection: 'row',
    gap: GRID_GAP
  },
  companionCell: {
    flex: 1
  },
  companionColumn: {
    flex: 1,
    gap: GRID_GAP
  },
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
  heroColumn: {
    flex: 1.55
  },
  masonryColumn: {
    flex: 1,
    gap: GRID_GAP
  },
  masonryRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: GRID_GAP
  },
  pairRow: {
    flexDirection: 'row',
    gap: GRID_GAP
  }
})

export default SSDashboardGrid
