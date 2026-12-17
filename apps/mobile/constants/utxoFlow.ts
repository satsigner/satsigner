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
