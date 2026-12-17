import { Colors } from '@/styles'
import type { UtxoFlowFilters } from '@/types/models/UtxoFlow'

export const UTXO_FLOW_DEFAULT_FILTERS: UtxoFlowFilters = {
  onlyLineage: false,
  showExternal: true,
  showSpent: true
}

export const UTXO_FLOW_COLUMN_WIDTH_PX = 110
export const UTXO_FLOW_ROW_HEIGHT_PX = 56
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
