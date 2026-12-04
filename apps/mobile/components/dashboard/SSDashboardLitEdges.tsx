import { LinearGradient } from 'expo-linear-gradient'
import { StyleSheet } from 'react-native'
import type { ViewProps } from 'react-native'

import {
  getFieldGradientSpan,
  getFieldLightScale
} from '@/utils/dashboardLight'
import type { LightField, LightFrame } from '@/utils/dashboardLight'

type SSDashboardLitEdgesProps = {
  frame: LightFrame | null
  field: LightField | null
  intensity?: number
}

const DECORATION_POINTER_EVENTS: ViewProps['pointerEvents'] = 'none'

// Same key light as the elevated SSButton, placed above the top-left of the
// grid: the top edge peaks left of the grid's centre, left edges outshine
// right edges, and bottom edges fall into shadow.
const TOP_EDGE_FADE = 0.05
const TOP_EDGE_PEAK = 0.17
const TOP_EDGE_PEAK_LOCATION = 0.32
const LEFT_EDGE_TOP = 0.12
const LEFT_EDGE_BOTTOM = 0.02
const RIGHT_EDGE_TOP = 0.06
const RIGHT_EDGE_BOTTOM = 0.01
const BOTTOM_SHADOW_EDGE = 'rgba(0,0,0,0.18)'
const BOTTOM_SHADOW_PEAK = 'rgba(0,0,0,0.35)'

function whiteAlpha(alpha: number) {
  return `rgba(255,255,255,${Math.min(alpha, 1).toFixed(3)})`
}

function SSDashboardLitEdges({
  frame,
  field,
  intensity = 1
}: SSDashboardLitEdgesProps) {
  const horizontal = getFieldGradientSpan('horizontal', frame, field)
  const vertical = getFieldGradientSpan('vertical', frame, field)
  const topLight = intensity * getFieldLightScale(frame, field)
  const sideLight = (alpha: number) => whiteAlpha(alpha * intensity)

  return (
    <>
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={[
          whiteAlpha(TOP_EDGE_FADE * topLight),
          whiteAlpha(TOP_EDGE_PEAK * topLight),
          whiteAlpha(TOP_EDGE_FADE * topLight)
        ]}
        locations={[0, TOP_EDGE_PEAK_LOCATION, 1]}
        start={horizontal.start}
        end={horizontal.end}
        style={[styles.edge, styles.edgeTop]}
      />
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={[sideLight(LEFT_EDGE_TOP), sideLight(LEFT_EDGE_BOTTOM)]}
        start={vertical.start}
        end={vertical.end}
        style={[styles.edge, styles.edgeLeft]}
      />
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={[sideLight(RIGHT_EDGE_TOP), sideLight(RIGHT_EDGE_BOTTOM)]}
        start={vertical.start}
        end={vertical.end}
        style={[styles.edge, styles.edgeRight]}
      />
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={[BOTTOM_SHADOW_EDGE, BOTTOM_SHADOW_PEAK, BOTTOM_SHADOW_EDGE]}
        start={horizontal.start}
        end={horizontal.end}
        style={[styles.edge, styles.edgeBottom]}
      />
    </>
  )
}

const styles = StyleSheet.create({
  edge: {
    position: 'absolute'
  },
  edgeBottom: {
    bottom: 0,
    height: 1,
    left: 0,
    right: 0
  },
  edgeLeft: {
    bottom: 0,
    left: 0,
    top: 0,
    width: 1
  },
  edgeRight: {
    bottom: 0,
    right: 0,
    top: 0,
    width: 1
  },
  edgeTop: {
    height: 1,
    left: 0,
    right: 0,
    top: 0
  }
})

export default SSDashboardLitEdges
