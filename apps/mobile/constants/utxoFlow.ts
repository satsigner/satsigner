import { Colors } from '@/styles'
import type { UtxoFlowFilters } from '@/types/models/UtxoFlow'

export const UTXO_FLOW_DEFAULT_FILTERS: UtxoFlowFilters = {
  onlyLineage: false,
  showExternal: true,
  showLabels: true,
  showSenderChange: true,
  showSpent: true
}

export const UTXO_FLOW_FILTER_OPTIONS: {
  key: keyof UtxoFlowFilters
  labelKey: string
}[] = [
  { key: 'showSpent', labelKey: 'utxoFlow.filter.showSpent' },
  { key: 'showExternal', labelKey: 'utxoFlow.filter.showExternal' },
  { key: 'showSenderChange', labelKey: 'utxoFlow.filter.showSenderChange' },
  { key: 'onlyLineage', labelKey: 'utxoFlow.filter.onlyLineage' },
  { key: 'showLabels', labelKey: 'utxoFlow.filter.showLabels' }
]

export const UTXO_FLOW_FILTER_AUTO_OFF_NODE_COUNT: Partial<
  Record<keyof UtxoFlowFilters, number>
> = {
  showExternal: 500,
  showLabels: 200,
  showSenderChange: 500,
  showSpent: 1000
}

export const UTXO_FLOW_COLUMN_WIDTH_PX = 110
export const UTXO_FLOW_ROW_HEIGHT_PX = 72
export const UTXO_FLOW_PADDING_PX = 40
export const UTXO_FLOW_NODE_RADIUS_MIN_PX = 5
export const UTXO_FLOW_NODE_RADIUS_MAX_PX = 20
export const UTXO_FLOW_LINK_WIDTH_MIN_PX = 1
export const UTXO_FLOW_LINK_WIDTH_MAX_PX = 8
export const UTXO_FLOW_HIT_SLOP_PX = 8
export const UTXO_FLOW_DIMMED_OPACITY = 0.15

export const UTXO_FLOW_BARYCENTER_MAX_NODES = 3000
export const UTXO_FLOW_BARYCENTER_SWEEPS = ['down', 'up', 'down'] as const

export const UTXO_FLOW_COLORS = {
  changeLegend: Colors.gray[300],
  external: Colors.mutedCyan,
  labelAmount: Colors.white,
  labelCaption: Colors.gray[300],
  labelUnit: Colors.gray[200],
  link: Colors.gray[600],
  linkHighlighted: Colors.gray[100],
  mergeTx: Colors.warning,
  selectedStroke: Colors.white,
  spent: Colors.gray[500],
  tx: Colors.gray[200],
  unspent: Colors.mainGreen
}

export const UTXO_FLOW_SELECTED_STROKE_WIDTH_PX = 2
export const UTXO_FLOW_CHANGE_RING_WIDTH_PX = 3
export const UTXO_FLOW_LEGEND_SWATCH_PX = 10
export const UTXO_FLOW_MIN_SCALE = 0.2
export const UTXO_FLOW_MAX_SCALE = 5

export const UTXO_FLOW_LABEL_WIDTH_PX = 100
export const UTXO_FLOW_LABEL_OFFSET_Y_PX = 3
export const UTXO_FLOW_LABEL_MAX_LINES = 2
export const UTXO_FLOW_LABEL_FONT_SIZE = 10
export const UTXO_FLOW_LABEL_SMALL_FONT_SIZE = 8
export const UTXO_FLOW_LABEL_FONT_WEIGHT = 500
