/**
 * Localized prose for heuristic findings.
 *
 * The engine emits English text plus interpolation params, keyed by a stable
 * finding id (and an optional `_variant`). The translations live in
 * locales/privacyFindings.json under `finding.<id>.<field>[.<variant>]`
 * (from Copexit/am-i-exposed, MIT). When a key is missing the engine's own
 * English text is shown, so a new heuristic never renders blank.
 */
import rawStrings from '@/locales/privacyFindings.json'

import type { Finding } from './types'

type FindingField = 'title' | 'description' | 'recommendation'

export type FindingText = {
  title: string
  description: string
  recommendation: string
}

const STRINGS: Record<string, string> = rawStrings

const PLACEHOLDER = /%\{(\w+)\}/g

export function localizeFinding(finding: Finding): FindingText {
  return {
    description: textOf(finding, 'description'),
    recommendation: textOf(finding, 'recommendation'),
    title: textOf(finding, 'title')
  }
}

function textOf(finding: Finding, field: FindingField) {
  const template = templateOf(finding, field)
  if (template === undefined) {
    return finding[field]
  }
  return interpolate(template, finding.params)
}

function templateOf(finding: Finding, field: FindingField) {
  const base = `finding.${finding.id}.${field}`
  const variant = finding.params?._variant
  return (variant ? STRINGS[`${base}.${variant}`] : undefined) ?? STRINGS[base]
}

function interpolate(template: string, params: Finding['params']) {
  if (!params) {
    return template
  }

  return template.replace(PLACEHOLDER, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}
