import {
  ARK_BOARD_PAYJOIN_NATIVE_MISSING,
  ARK_LEGACY_BOARD_FUNDING_MISMATCH
} from '@/constants/ark'
import { PAYJOIN_BOARD_COSIGN_FAILED_ERROR } from '@/constants/payjoin'
import { displayBoardPayjoinError } from '@/hooks/useArkBoardPayjoin'
import { t } from '@/locales'

describe('displayBoardPayjoinError', () => {
  it('returns undefined when there is no error', () => {
    expect(displayBoardPayjoinError(undefined)).toBeUndefined()
  })

  it('translates the bare missing native board methods error', () => {
    expect(displayBoardPayjoinError(ARK_BOARD_PAYJOIN_NATIVE_MISSING)).toBe(
      t('ark.board.error.payjoinNative')
    )
  })

  it('translates missing native board methods wrapped by board cosign failure', () => {
    expect(
      displayBoardPayjoinError(
        `${PAYJOIN_BOARD_COSIGN_FAILED_ERROR}: ${ARK_BOARD_PAYJOIN_NATIVE_MISSING}`
      )
    ).toBe(t('ark.board.error.payjoinNative'))
  })

  it('translates the bare legacy funding mismatch error', () => {
    expect(displayBoardPayjoinError(ARK_LEGACY_BOARD_FUNDING_MISMATCH)).toBe(
      t('ark.board.cosign.error.legacyFundingMismatch')
    )
  })

  it('translates legacy funding mismatch wrapped by board cosign failure', () => {
    expect(
      displayBoardPayjoinError(
        `${PAYJOIN_BOARD_COSIGN_FAILED_ERROR}: ${ARK_LEGACY_BOARD_FUNDING_MISMATCH}`
      )
    ).toBe(t('ark.board.cosign.error.legacyFundingMismatch'))
  })

  it('passes through unknown errors unchanged', () => {
    expect(
      displayBoardPayjoinError('board cosign failed: server rejected board')
    ).toBe('board cosign failed: server rejected board')
  })
})
