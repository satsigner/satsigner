/** Recommended fee rates (sat/vB) from the configured blockchain backend. */
export type RecommendedFees = {
  fastestFee: number
  halfHourFee: number
  hourFee: number
  economyFee: number
  minimumFee: number
}
