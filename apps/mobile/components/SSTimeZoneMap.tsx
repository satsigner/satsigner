import { StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import SSText from '@/components/SSText'
import { MINUTES_PER_HOUR } from '@/constants/time'
import {
  TIME_ZONE_DATE_LINE,
  TIME_ZONE_LAND,
  TIME_ZONE_MAP_SIZE,
  TIME_ZONE_OCEAN_BANDS
} from '@/constants/timeZoneMap'
import { Colors } from '@/styles'
import type { TimeZoneMapMarker } from '@/types/ui/timeZoneMap'
import { getNightPath, projectToMap } from '@/utils/timeZoneMap'

type SSTimeZoneMapProps = {
  target: Date
  markers: TimeZoneMapMarker[]
  homeOffsetMinutes: number | null
  highlightedOffsetsMinutes: number[]
}

const DATE_LINE_WIDTH = 0.8
const MARKER_SIZE = 7
const HOME_MARKER_SIZE = 9
const LABEL_OFFSET = 6
const LABEL_WIDTH = 90
// Past this share of the width a label would run off the right edge, so it
// sits left of its marker instead.
const LABEL_FLIP_FRACTION = 0.7

const VIEW_BOX = `0 0 ${TIME_ZONE_MAP_SIZE.width} ${TIME_ZONE_MAP_SIZE.height}`
const ASPECT_RATIO = TIME_ZONE_MAP_SIZE.width / TIME_ZONE_MAP_SIZE.height

function toneIndex(offsetMinutes: number) {
  return Math.abs(Math.floor(offsetMinutes / MINUTES_PER_HOUR)) % 2
}

function getFill(
  offsetMinutes: number,
  homeOffsetMinutes: number | null,
  highlighted: Set<number>,
  palette: { tones: string[]; highlight: string; home: string }
) {
  if (offsetMinutes === homeOffsetMinutes) {
    return palette.home
  }
  if (highlighted.has(offsetMinutes)) {
    return palette.highlight
  }
  return palette.tones[toneIndex(offsetMinutes)]
}

const OCEAN_PALETTE = {
  highlight: Colors.timeZoneMap.oceanHighlight,
  home: Colors.timeZoneMap.oceanHome,
  tones: Colors.timeZoneMap.oceanTones
}
const LAND_PALETTE = {
  highlight: Colors.timeZoneMap.landHighlight,
  home: Colors.timeZoneMap.landHome,
  tones: Colors.timeZoneMap.landTones
}

function SSTimeZoneMap({
  target,
  markers,
  homeOffsetMinutes,
  highlightedOffsetsMinutes
}: SSTimeZoneMapProps) {
  const highlighted = new Set(highlightedOffsetsMinutes)

  return (
    <View style={styles.container}>
      <Svg viewBox={VIEW_BOX} width="100%" height="100%">
        {TIME_ZONE_OCEAN_BANDS.map((band) => (
          <Path
            key={`ocean-${band.offsetMinutes}`}
            d={band.d}
            fill={getFill(
              band.offsetMinutes,
              homeOffsetMinutes,
              highlighted,
              OCEAN_PALETTE
            )}
          />
        ))}
        {TIME_ZONE_LAND.map((land) => (
          <Path
            key={`land-${land.offsetMinutes}`}
            d={land.d}
            fill={getFill(
              land.offsetMinutes,
              homeOffsetMinutes,
              highlighted,
              LAND_PALETTE
            )}
          />
        ))}
        <Path d={getNightPath(target)} fill={Colors.timeZoneMap.night} />
        <Path
          d={TIME_ZONE_DATE_LINE}
          fill="none"
          stroke={Colors.gray[600]}
          strokeWidth={DATE_LINE_WIDTH}
        />
      </Svg>
      {markers.map((marker) => {
        const { x, y } = projectToMap(marker.lat, marker.lon)
        const size = marker.isHome ? HOME_MARKER_SIZE : MARKER_SIZE
        const labelSide =
          x / TIME_ZONE_MAP_SIZE.width > LABEL_FLIP_FRACTION
            ? styles.labelLeft
            : styles.labelRight
        return (
          <View
            key={marker.id}
            pointerEvents="none"
            style={[
              styles.marker,
              {
                left: `${(x / TIME_ZONE_MAP_SIZE.width) * 100}%`,
                top: `${(y / TIME_ZONE_MAP_SIZE.height) * 100}%`
              }
            ]}
          >
            <View
              style={[
                styles.dot,
                marker.isHome && styles.homeDot,
                {
                  borderRadius: size / 2,
                  height: size,
                  marginLeft: -size / 2,
                  marginTop: -size / 2,
                  width: size
                }
              ]}
            />
            <SSText
              size="xxs"
              numberOfLines={1}
              style={[
                styles.label,
                labelSide,
                marker.isHome && styles.homeLabel
              ]}
            >
              {marker.label}
            </SSText>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    aspectRatio: ASPECT_RATIO,
    backgroundColor: Colors.gray[950],
    overflow: 'hidden',
    width: '100%'
  },
  dot: {
    backgroundColor: Colors.gray[100],
    borderColor: Colors.black,
    borderWidth: 1
  },
  homeDot: {
    backgroundColor: Colors.white
  },
  homeLabel: {
    color: Colors.white
  },
  label: {
    color: Colors.gray[100],
    position: 'absolute',
    textShadowColor: Colors.black,
    textShadowOffset: { height: 0, width: 0 },
    textShadowRadius: 3,
    top: -LABEL_OFFSET,
    width: LABEL_WIDTH
  },
  labelLeft: {
    right: LABEL_OFFSET,
    textAlign: 'right'
  },
  labelRight: {
    left: LABEL_OFFSET
  },
  // Zero width puts both label sides at the same distance from the point.
  marker: {
    position: 'absolute',
    width: 0
  }
})

export default SSTimeZoneMap
