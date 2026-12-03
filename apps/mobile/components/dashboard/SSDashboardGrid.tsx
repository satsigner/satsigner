import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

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

function SSDashboardGrid<T extends LayoutableWidget>({
  bands,
  layoutKey = 'default',
  renderWidget
}: SSDashboardGridProps<T>) {
  return (
    <View style={styles.container}>
      {bands.map((band, bandIndex) => {
        const entering = FadeInDown.duration(BAND_ENTER_DURATION_MS).delay(
          bandIndex * BAND_STAGGER_MS
        )

        if (band.kind === 'full') {
          return (
            <Animated.View
              entering={entering}
              key={`${layoutKey}-full-${band.widget.id}`}
              style={styles.fullRow}
            >
              {renderWidget(band.widget)}
            </Animated.View>
          )
        }

        if (band.kind === 'asymmetric') {
          return (
            <Animated.View
              entering={entering}
              key={`${layoutKey}-asym-${band.hero.id}`}
              style={styles.asymmetricRow}
            >
              <View style={styles.heroColumn}>{renderWidget(band.hero)}</View>
              <View style={styles.companionColumn}>
                <View style={styles.companionCell}>
                  {renderWidget(band.companions[0])}
                </View>
                <View style={styles.companionCell}>
                  {renderWidget(band.companions[1])}
                </View>
              </View>
            </Animated.View>
          )
        }

        if (band.kind === 'pair') {
          return (
            <Animated.View
              entering={entering}
              key={`${layoutKey}-pair-${band.left.id}-${band.right.id}`}
              style={styles.pairRow}
            >
              <View style={styles.equalColumn}>{renderWidget(band.left)}</View>
              <View style={styles.equalColumn}>{renderWidget(band.right)}</View>
            </Animated.View>
          )
        }

        return (
          <Animated.View
            entering={entering}
            key={`${layoutKey}-masonry-${bandIndex}`}
            style={styles.masonryRow}
          >
            <View style={styles.masonryColumn}>
              {band.left.map((item) => (
                <View key={`${layoutKey}-${item.id}`}>
                  {renderWidget(item)}
                </View>
              ))}
            </View>
            <View style={styles.masonryColumn}>
              {band.right.map((item) => (
                <View key={`${layoutKey}-${item.id}`}>
                  {renderWidget(item)}
                </View>
              ))}
            </View>
          </Animated.View>
        )
      })}
    </View>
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
