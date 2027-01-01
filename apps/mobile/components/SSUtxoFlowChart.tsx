import {
  Canvas,
  Circle,
  Group,
  Paragraph,
  Path,
  Rect,
  Skia,
  TextAlign
} from '@shopify/react-native-skia'
import type { SkTypefaceFontProvider } from '@shopify/react-native-skia'
import { StyleSheet, View } from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'
import Animated from 'react-native-reanimated'

import {
  UTXO_FLOW_CHANGE_RING_WIDTH_PX,
  UTXO_FLOW_COLORS,
  UTXO_FLOW_DIMMED_OPACITY,
  UTXO_FLOW_HIT_SLOP_PX,
  UTXO_FLOW_LABEL_FONT_SIZE,
  UTXO_FLOW_LABEL_FONT_WEIGHT,
  UTXO_FLOW_LABEL_MAX_LINES,
  UTXO_FLOW_LABEL_OFFSET_Y_PX,
  UTXO_FLOW_LABEL_SMALL_FONT_SIZE,
  UTXO_FLOW_LABEL_WIDTH_PX,
  UTXO_FLOW_MAX_SCALE,
  UTXO_FLOW_MIN_SCALE,
  UTXO_FLOW_SELECTED_STROKE_WIDTH_PX
} from '@/constants/utxoFlow'
import { useGeistFonts } from '@/hooks/useGeistFonts'
import { useGestures } from '@/hooks/useGestures'
import { useLayout } from '@/hooks/useLayout'
import { Typography } from '@/styles'
import type {
  UtxoFlowAmountPreferences,
  UtxoFlowLayout,
  UtxoFlowLayoutNode,
  UtxoFlowNode
} from '@/types/models/UtxoFlow'
import {
  getUtxoFlowNodeAccessibilityLabel,
  getUtxoFlowNodeLabelText
} from '@/utils/utxoFlow'

import SSPressable from './SSPressable'

type SSUtxoFlowChartProps = UtxoFlowAmountPreferences & {
  layout: UtxoFlowLayout
  selectedId?: string
  highlightedIds?: ReadonlySet<string>
  showLabels: boolean
  onSelectNode: (nodeId: string) => void
}

type SSUtxoFlowNodeLabelProps = {
  item: UtxoFlowLayoutNode
  fontManager: SkTypefaceFontProvider
  amountPreferences: UtxoFlowAmountPreferences
  opacity: number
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

const LABEL_TEXT_STYLE = {
  fontFamilies: [Typography.geistSkiaFamily],
  fontStyle: { weight: UTXO_FLOW_LABEL_FONT_WEIGHT }
}

const NBSP = '\u00A0'

function SSUtxoFlowNodeLabel({
  item,
  fontManager,
  amountPreferences,
  opacity
}: SSUtxoFlowNodeLabelProps) {
  const { node, radius, x, y } = item
  const { amount, caption, unit } = getUtxoFlowNodeLabelText(
    node,
    amountPreferences
  )
  const builder = Skia.ParagraphBuilder.Make(
    {
      ellipsis: '…',
      maxLines: UTXO_FLOW_LABEL_MAX_LINES,
      textAlign: TextAlign.Center
    },
    fontManager
  )
  if (amount) {
    builder
      .pushStyle({
        ...LABEL_TEXT_STYLE,
        color: Skia.Color(UTXO_FLOW_COLORS.labelAmount),
        fontSize: UTXO_FLOW_LABEL_FONT_SIZE
      })
      .addText(amount)
      .pushStyle({
        ...LABEL_TEXT_STYLE,
        color: Skia.Color(UTXO_FLOW_COLORS.labelUnit),
        fontSize: UTXO_FLOW_LABEL_SMALL_FONT_SIZE
      })
      .addText(`${NBSP}${unit}${caption ? '\n' : ''}`)
  }
  builder
    .pushStyle({
      ...LABEL_TEXT_STYLE,
      color: Skia.Color(UTXO_FLOW_COLORS.labelCaption),
      fontSize: UTXO_FLOW_LABEL_SMALL_FONT_SIZE
    })
    .addText(caption)
    .pop()
  const paragraph = builder.build()
  paragraph.layout(UTXO_FLOW_LABEL_WIDTH_PX)
  return (
    <Group opacity={opacity}>
      <Paragraph
        paragraph={paragraph}
        x={x - UTXO_FLOW_LABEL_WIDTH_PX / 2}
        y={y + radius + UTXO_FLOW_LABEL_OFFSET_Y_PX}
        width={UTXO_FLOW_LABEL_WIDTH_PX}
      />
    </Group>
  )
}

function SSUtxoFlowChart({
  layout,
  selectedId,
  highlightedIds,
  showLabels,
  currencyUnit,
  privacyMode,
  useZeroPadding,
  onSelectNode
}: SSUtxoFlowChartProps) {
  const fontManager = useGeistFonts()
  const amountPreferences = { currencyUnit, privacyMode, useZeroPadding }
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
          {showLabels &&
            fontManager &&
            layout.nodes.map((item) => (
              <SSUtxoFlowNodeLabel
                key={item.node.id}
                item={item}
                fontManager={fontManager}
                amountPreferences={amountPreferences}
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
                accessibilityRole="button"
                accessibilityLabel={getUtxoFlowNodeAccessibilityLabel(
                  node,
                  amountPreferences
                )}
                accessibilityState={{ selected: node.id === selectedId }}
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
