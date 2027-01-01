import {
  DESIGN_CHAT_PSBT_CARDS,
  DESIGN_CHAT_SIGN_CARDS
} from '@/constants/designNostrSamples'
import {
  DESIGN_SAMPLE_SET_LABEL_KEYS,
  DESIGN_TAG_STATES,
  DESIGN_TRANSACTION_CARD_STATES,
  DESIGN_WORD_STATES
} from '@/constants/designSampleVariations'
import { DESIGN_FEATURE_IDS } from '@/constants/designSystem'
import { t } from '@/locales'

const ICON_GROUP_KEYS = [
  'navigation',
  'signerBitcoin',
  'signerLayers',
  'signerNostr',
  'explorer',
  'converter',
  'settings',
  'actions',
  'status'
]

describe('design system locale keys', () => {
  it.each(DESIGN_FEATURE_IDS)('has a title for the %s feature', (feature) => {
    expect(
      t(`settings.developer.designSystem.features.${feature}`)
    ).not.toMatch(/missing/i)
    expect(
      t(`settings.developer.designSystem.features.${feature}Description`)
    ).not.toMatch(/missing/i)
  })

  it.each(ICON_GROUP_KEYS)('has a title for the %s icon group', (group) => {
    expect(
      t(`settings.developer.designSystem.icons.group.${group}`)
    ).not.toMatch(/missing/i)
  })

  it.each([
    ...Object.values(DESIGN_SAMPLE_SET_LABEL_KEYS),
    ...DESIGN_TRANSACTION_CARD_STATES.map((state) => state.title),
    ...DESIGN_TAG_STATES.map((state) => state.title),
    ...DESIGN_WORD_STATES.map((state) => state.title),
    ...DESIGN_CHAT_SIGN_CARDS.map((card) => card.labelKey),
    ...DESIGN_CHAT_PSBT_CARDS.map((card) => card.labelKey),
    'refreshData',
    'nostrChatSessionMenu',
    'sessionMenuDefault',
    'sessionMenuNamed',
    'nostrChatSignCards',
    'nostrChatPsbtCards',
    'brantaPayees',
    'brantaPayeeFull',
    'brantaPayeeNameOnly',
    'brantaNotices',
    'brantaNoticeTampered',
    'brantaNoticeIncomplete',
    'brantaNoticeUnavailable',
    'brantaTransactionCard',
    'brantaModals',
    'brantaOpenLookupModal',
    'brantaOpenLogoModal'
  ])('has a string for the %s preview key', (key) => {
    expect(
      t(`settings.developer.designSystem.features.${key}`, { count: 2 })
    ).not.toMatch(/missing/i)
  })

  it.each([
    'openSyncWarningQuick',
    'openSyncWarningFull',
    'openSyncWarningChecking'
  ])('has a string for the %s component sample', (key) => {
    expect(t(`settings.developer.designSystem.components.${key}`)).not.toMatch(
      /missing/i
    )
  })

  it('keeps the existing design entry label', () => {
    expect(t('settings.developer.design')).toBe('Design')
  })
})
