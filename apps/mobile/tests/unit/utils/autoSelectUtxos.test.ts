import { AUTO_SELECT_FROM_URI_SEARCH_PARAM } from '@/constants/autoSelectUtxos'
import { DUST_LIMIT, SATS_PER_BITCOIN } from '@/constants/btc'
import {
  getBitcoinUriAmountSats,
  isAutoSelectFromUriSearchParam,
  isUriPaymentAmount,
  rememberUserSelection,
  resolveUriAutoSelectAlgorithm,
  shouldApplyDefaultAutoSelectFromUri,
  shouldApplyUtxoSelection,
  shouldAutoSelectUtxosFromBitcoinUri,
  shouldAutoSelectUtxosFromParsedAmount
} from '@/utils/autoSelectUtxos'

describe('autoSelectUtxos helpers', () => {
  describe('shouldApplyUtxoSelection', () => {
    it('runs an automatic method again while it is active', () => {
      expect(shouldApplyUtxoSelection('efficiency', 'efficiency')).toBe(true)
      expect(shouldApplyUtxoSelection('privacy', 'privacy')).toBe(true)
    })

    it('runs an automatic method over a hand-picked selection', () => {
      expect(shouldApplyUtxoSelection('efficiency', 'user')).toBe(true)
    })

    it('keeps a hand-picked selection when user is chosen again', () => {
      expect(shouldApplyUtxoSelection('user', 'user')).toBe(false)
    })

    it('restores the user selection over an automatic method', () => {
      expect(shouldApplyUtxoSelection('user', 'efficiency')).toBe(true)
    })
  })

  describe('isUriPaymentAmount', () => {
    it('returns false below dust limit', () => {
      expect(isUriPaymentAmount(DUST_LIMIT - 1)).toBe(false)
      expect(isUriPaymentAmount(1)).toBe(false)
    })

    it('returns true at or above dust limit', () => {
      expect(isUriPaymentAmount(DUST_LIMIT)).toBe(true)
      expect(isUriPaymentAmount(50_000)).toBe(true)
    })
  })

  describe('isAutoSelectFromUriSearchParam', () => {
    it('matches the auto-select navigation flag', () => {
      expect(
        isAutoSelectFromUriSearchParam(AUTO_SELECT_FROM_URI_SEARCH_PARAM)
      ).toBe(true)
      expect(isAutoSelectFromUriSearchParam(undefined)).toBe(false)
    })
  })

  describe('shouldAutoSelectUtxosFromParsedAmount', () => {
    it('returns true for payment amounts at or above dust', () => {
      expect(
        shouldAutoSelectUtxosFromParsedAmount(DUST_LIMIT / SATS_PER_BITCOIN)
      ).toBe(true)
    })

    it('returns false for missing or dust amounts', () => {
      expect(shouldAutoSelectUtxosFromParsedAmount(undefined)).toBe(false)
      expect(shouldAutoSelectUtxosFromParsedAmount(1 / SATS_PER_BITCOIN)).toBe(
        false
      )
    })
  })

  describe('getBitcoinUriAmountSats', () => {
    it('parses amount from a valid bitcoin URI', () => {
      expect(
        getBitcoinUriAmountSats(
          'bitcoin:bc1qrc9ty0xfv908ja5r6xmzpnnr2ug6sfu0tl8j26?amount=0.001'
        )
      ).toBe(100_000)
    })
  })

  describe('shouldAutoSelectUtxosFromBitcoinUri', () => {
    it('returns true when URI includes a payment amount', () => {
      expect(
        shouldAutoSelectUtxosFromBitcoinUri(
          'bitcoin:bc1qrc9ty0xfv908ja5r6xmzpnnr2ug6sfu0tl8j26?amount=0.001'
        )
      ).toBe(true)
    })
  })

  describe('resolveUriAutoSelectAlgorithm', () => {
    it('keeps the default for a plain send', () => {
      expect(
        resolveUriAutoSelectAlgorithm({
          defaultAlgorithm: 'privacy',
          isArkBoardFunding: false,
          isPayjoin: false
        })
      ).toBe('privacy')
    })

    it('uses efficiency for payjoin invoices and Ark boards', () => {
      expect(
        resolveUriAutoSelectAlgorithm({
          defaultAlgorithm: 'privacy',
          isArkBoardFunding: false,
          isPayjoin: true
        })
      ).toBe('efficiency')
      expect(
        resolveUriAutoSelectAlgorithm({
          defaultAlgorithm: 'privacy',
          isArkBoardFunding: true,
          isPayjoin: false
        })
      ).toBe('efficiency')
    })
  })

  describe('shouldApplyDefaultAutoSelectFromUri', () => {
    it('waits for decoy address in privacy mode', () => {
      expect(
        shouldApplyDefaultAutoSelectFromUri({
          algorithm: 'privacy',
          decoyAddress: undefined,
          outputsLength: 1
        })
      ).toBe(false)
    })

    it('applies when privacy prerequisites are ready', () => {
      expect(
        shouldApplyDefaultAutoSelectFromUri({
          algorithm: 'privacy',
          decoyAddress: 'tb1qexample',
          outputsLength: 1
        })
      ).toBe(true)
    })

    it('applies efficiency when outputs exist', () => {
      expect(
        shouldApplyDefaultAutoSelectFromUri({
          algorithm: 'efficiency',
          outputsLength: 1
        })
      ).toBe(true)
    })
  })

  describe('rememberUserSelection', () => {
    const userPicked = ['user-a']
    const privacyPicked = ['privacy-a', 'privacy-b']
    const efficiencyPicked = ['efficiency-a']

    it('captures the inputs when leaving the user selection', () => {
      expect(rememberUserSelection('user', userPicked, undefined)).toBe(
        userPicked
      )
    })

    it('keeps the saved inputs when leaving an automatic method', () => {
      expect(rememberUserSelection('privacy', privacyPicked, userPicked)).toBe(
        userPicked
      )
      expect(
        rememberUserSelection('efficiency', efficiencyPicked, userPicked)
      ).toBe(userPicked)
    })

    it('restores the hand-picked inputs after user, privacy, efficiency, user', () => {
      const leavingUser = rememberUserSelection('user', userPicked, undefined)
      const leavingPrivacy = rememberUserSelection(
        'privacy',
        privacyPicked,
        leavingUser
      )
      const leavingEfficiency = rememberUserSelection(
        'efficiency',
        efficiencyPicked,
        leavingPrivacy
      )
      expect(leavingEfficiency).toBe(userPicked)
    })

    it('has nothing to restore when the user never picked inputs', () => {
      expect(
        rememberUserSelection('privacy', privacyPicked, undefined)
      ).toBeUndefined()
    })

    it('has nothing to restore when leaving an empty user selection', () => {
      const leavingUser = rememberUserSelection('user', [], undefined)
      expect(leavingUser).toBeUndefined()
      expect(
        rememberUserSelection('privacy', privacyPicked, leavingUser)
      ).toBeUndefined()
    })
  })
})
