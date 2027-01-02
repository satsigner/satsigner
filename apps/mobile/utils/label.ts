import type { TextFontSize } from '@/styles/sizes'
import { parseLabel } from '@/utils/parse'

const LABEL_TEXT_SIZE_SM_THRESHOLD = 48
const LABEL_TEXT_SIZE_MD_THRESHOLD = 32
const LABEL_TEXT_SIZE_LG_THRESHOLD = 20

/**
 * Scale label text down as it grows so long notes stay readable on cards
 * and detail screens (and match while editing).
 */
function getLabelTextSize(label: string): TextFontSize {
  if (label.length > LABEL_TEXT_SIZE_SM_THRESHOLD) {
    return 'sm'
  }
  if (label.length > LABEL_TEXT_SIZE_MD_THRESHOLD) {
    return 'md'
  }
  if (label.length > LABEL_TEXT_SIZE_LG_THRESHOLD) {
    return 'lg'
  }
  return 'xl'
}

type LabelDraft = {
  labelText: string
  selectedTags: string[]
}

/**
 * Tags of a label being saved that the app-wide tag list does not hold yet.
 * Selected tags are taken as they are: re-parsing them from the saved label
 * would cut a tag like `road-trip` down to `road`.
 */
function getNewLabelTags(
  { labelText, selectedTags }: LabelDraft,
  knownTags: string[]
): string[] {
  const labelTags = new Set([...selectedTags, ...parseLabel(labelText).tags])
  return [...labelTags].filter((tag) => !knownTags.includes(tag))
}

export { getLabelTextSize, getNewLabelTags }
