import { Canvas, Circle, Group, Path, Rect } from '@shopify/react-native-skia'
import { StyleSheet, View } from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'
import Animated from 'react-native-reanimated'

import {
  UTXO_FLOW_CHANGE_RING_WIDTH_PX,
  UTXO_FLOW_COLORS,
  UTXO_FLOW_DIMMED_OPACITY,
  UTXO_FLOW_HIT_SLOP_PX,
  UTXO_FLOW_MAX_SCALE,
  UTXO_FLOW_MIN_SCALE,
  UTXO_FLOW_SELECTED_STROKE_WIDTH_PX
} from '@/constants/utxoFlow'
import { useGestures } from '@/hooks/useGestures'
import { useLayout } from '@/hooks/useLayout'
import type {
  UtxoFlowLayout,
  UtxoFlowLayoutNode,
  UtxoFlowNode
} from '@/types/models/UtxoFlow'

import SSPressable from './SSPressable'

type SSUtxoFlowChartProps = {
  layout: UtxoFlowLayout
  selectedId?: string
  highlightedIds?: ReadonlySet<string>
  onSelectNode: (nodeId: string) => void
}

type SSUtxoFlowNodeShapeProps = {
  item: UtxoFlowLayoutNode
  isSelected: boolean
  opacity: number
}

function getNodeColor(node: UtxoFlowNode) {
  if (node.kind === 'output') {
    return UTXO_FLOW_COLORS[node.state]
  }
  return node.isMerge ? UTXO_FLOW_COLORS.mergeTx : UTXO_FLOW_COLORS.tx
}

function getOpacity(
  nodeId: string,
  highlightedIds: ReadonlySet<string> | undefined
) {
  if (!highlightedIds || highlightedIds.has(nodeId)) {
    return 1
  }
  return UTXO_FLOW_DIMMED_OPACITY
}

function SSUtxoFlowNodeShape({
  item,
  isSelected,
  opacity
}: SSUtxoFlowNodeShapeProps) {
  const { node, radius, x, y } = item
  const color = getNodeColor(node)
  if (node.kind === 'output') {
    return (
      <Group opacity={opacity}>
        {node.isChange ? (
          <Circle
            cx={x}
            cy={y}
            r={radius - UTXO_FLOW_CHANGE_RING_WIDTH_PX / 2}
            color={color}
            style="stroke"
            strokeWidth={UTXO_FLOW_CHANGE_RING_WIDTH_PX}
          />
        ) : (
          <Circle cx={x} cy={y} r={radius} color={color} />
        )}
        {isSelected && (
          <Circle
            cx={x}
            cy={y}
            r={radius + UTXO_FLOW_SELECTED_STROKE_WIDTH_PX}
            color={UTXO_FLOW_COLORS.selectedStroke}
            style="stroke"
            strokeWidth={UTXO_FLOW_SELECTED_STROKE_WIDTH_PX}
          />
        )}
      </Group>
    )
  }
  return (
    <Group opacity={opacity}>
      <Rect
        x={x - radius}
        y={y - radius}
        width={radius * 2}
        height={radius * 2}
        color={color}
      />
      {isSelected && (
        <Rect
          x={x - radius - UTXO_FLOW_SELECTED_STROKE_WIDTH_PX}
          y={y - radius - UTXO_FLOW_SELECTED_STROKE_WIDTH_PX}
          width={(radius + UTXO_FLOW_SELECTED_STROKE_WIDTH_PX) * 2}
          height={(radius + UTXO_FLOW_SELECTED_STROKE_WIDTH_PX) * 2}
          color={UTXO_FLOW_COLORS.selectedStroke}
          style="stroke"
          strokeWidth={UTXO_FLOW_SELECTED_STROKE_WIDTH_PX}
        />
      )}
    </Group>
  )
}

function SSUtxoFlowChart({
  layout,
  selectedId,
  highlightedIds,
  onSelectNode
}: SSUtxoFlowChartProps) {
  const { width, height, onCanvasLayout } = useLayout()
  const center = { x: width / 2, y: height / 2 }
  const { animatedStyle, gestures, transform } = useGestures({
    center,
    height,
    initialTranslation: { x: Math.min(0, width - layout.width), y: 0 },
    isDoubleTapEnabled: true,
    maxPanPointers: 2,
    maxScale: UTXO_FLOW_MAX_SCALE,
    minPanPointers: 1,
    minScale: UTXO_FLOW_MIN_SCALE,
    shouldResetOnInteractionEnd: false,
    width
  })

  return (
    <View style={styles.container} onLayout={onCanvasLayout}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group transform={transform} origin={center}>
          {layout.edges.map((edge) => {
            const isHighlighted =
              highlightedIds?.has(edge.sourceId) &&
              highlightedIds.has(edge.targetId)
            return (
              <Path
                key={`${edge.sourceId}>${edge.targetId}`}
                path={edge.path}
                style="stroke"
                strokeWidth={edge.width}
                color={
                  isHighlighted
                    ? UTXO_FLOW_COLORS.linkHighlighted
                    : UTXO_FLOW_COLORS.link
                }
                opacity={
                  !highlightedIds || isHighlighted
                    ? 1
                    : UTXO_FLOW_DIMMED_OPACITY
                }
              />
            )
          })}
          {layout.nodes.map((item) => (
            <SSUtxoFlowNodeShape
              key={item.node.id}
              item={item}
              isSelected={item.node.id === selectedId}
              opacity={getOpacity(item.node.id, highlightedIds)}
            />
          ))}
        </Group>
      </Canvas>
      <GestureDetector gesture={gestures}>
        <View style={StyleSheet.absoluteFill}>
          <Animated.View style={[{ height, width }, animatedStyle]}>
            {layout.nodes.map(({ node, radius, x, y }) => (
              <SSPressable
                key={node.id}
                hitSlop={UTXO_FLOW_HIT_SLOP_PX}
                onPress={() => onSelectNode(node.id)}
                style={[
                  styles.hitTarget,
                  {
                    height: radius * 2,
                    left: x - radius,
                    top: y - radius,
                    width: radius * 2
                  }
                ]}
              />
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden'
  },
  hitTarget: {
    position: 'absolute'
  }
})

export default SSUtxoFlowChart
