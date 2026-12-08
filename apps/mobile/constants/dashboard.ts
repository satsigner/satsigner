import { Colors } from '@/styles'
import type { ConverterQuickPreset } from '@/types/ui/dashboard'

// Dashboards stay monochrome: attention reads as brighter and heavier text,
// never as a hue.
const {
  100: DASHBOARD_TEXT_SECONDARY,
  300: DASHBOARD_TEXT_MUTED,
  400: DASHBOARD_UNIT_COLOR,
  450: DASHBOARD_TEXT_FAINT
} = Colors.gray

export {
  DASHBOARD_TEXT_FAINT,
  DASHBOARD_TEXT_MUTED,
  DASHBOARD_TEXT_SECONDARY,
  DASHBOARD_UNIT_COLOR
}
export const DASHBOARD_TEXT_PRIMARY = Colors.white
export const DASHBOARD_KICKER_COLOR = DASHBOARD_TEXT_MUTED
export const DASHBOARD_KICKER_TRACKING = 1.6
export const DASHBOARD_AMOUNT_TRACKING = -0.4

export const DASHBOARD_ATTENTION_COLOR = Colors.white
export const DASHBOARD_ATTENTION_HAIRLINE = 'rgba(255,255,255,0.32)'
export const DASHBOARD_LIVE_DOT_COLOR = '#6CCB8B'

export const DASHBOARD_HAIRLINE = 'rgba(255,255,255,0.06)'
export const DASHBOARD_HAIRLINE_STRONG = 'rgba(255,255,255,0.12)'
// One step under the card's 3px radius so nested chips sit inside its curve.
export const DASHBOARD_CHIP_RADIUS = 2

export const CONVERTER_QUICK_PRESETS: ConverterQuickPreset[] = [
  { labelKey: 'dashboard.converter.preset1kSats', sats: 1000 },
  { labelKey: 'dashboard.converter.preset10kSats', sats: 10_000 },
  { labelKey: 'dashboard.converter.preset1mSats', sats: 1_000_000 },
  { labelKey: 'dashboard.converter.preset01Btc', sats: 10_000_000 }
]
