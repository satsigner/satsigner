import { PRIVACY_MASK } from '@/constants/privacy'
import { t } from '@/locales'
import {
  formatAddress,
  formatBlockWeight,
  formatBtc,
  formatConfirmations,
  formatConfirmationsWithBlock,
  formatDate,
  formatDifficulty,
  formatFeeRateSatPerVb,
  formatLargeNumber,
  formatMaskedFiat,
  formatMaskedSats,
  formatMilliseconds,
  formatNostrCardDate,
  formatNpub,
  formatNumber,
  formatSatsAsBtc,
  formatShortSats,
  formatShortPubkey,
  formatSpacedSatsAmount,
  formatTime,
  formatTxId,
  truncate
} from '@/utils/format'

jest.mock<typeof import('@/locales')>('@/locales', () => ({
  i18n: { locale: 'en' },
  t: jest.fn((key: string) => {
    const words: Record<string, string> = {
      'bitcoin.btc': 'BTC',
      'bitcoin.sats': 'sats',
      'numbers.billiard': 'billiard',
      'numbers.billion': 'billion',
      'numbers.milliard': 'milliard',
      'numbers.million': 'million',
      'numbers.quadrillion': 'quadrillion',
      'numbers.thousand': 'thousand',
      'numbers.trilliard': 'trilliard',
      'numbers.trillion': 'trillion'
    }
    return words[key] ?? key
  })
}))

describe('format utils', () => {
  describe('formatAddress', () => {
    const address = '1111111111111111111114oLvT2'

    it('should return an address with 16 or less characters', () => {
      expect(formatAddress('hi@satsigner.com')).toBe('hi@satsigner.com')
    })

    it('should keep 8 head and tail characters by default', () => {
      expect(formatAddress(address)).toBe('11111111...114oLvT2')
    })

    it('should use 6 characters for the default size', () => {
      expect(formatAddress(address, 'default')).toBe('111111...4oLvT2')
    })

    it('should use 4 characters for the compact size', () => {
      expect(formatAddress(address, 'compact')).toBe('1111...LvT2')
    })
  })

  describe('truncate', () => {
    it('should return the whole value when head + tail equals its length', () => {
      expect(truncate('abcdefghij', 6, 4)).toBe('abcdefghij')
    })

    it('should return the whole value when head + tail exceeds its length', () => {
      expect(truncate('abcdefghij', 8, 8)).toBe('abcdefghij')
    })

    it('should default the tail width to the head width', () => {
      expect(truncate('abcdefghijklmnop', 4)).toBe('abcd...mnop')
    })

    it('should not leak the whole value when tail is zero', () => {
      expect(truncate('abcdefghijklmnop', 4, 0)).toBe('abcd...')
    })
  })

  describe('formatNpub', () => {
    const npub = 'npub10elfcs4fr0l0r8af98jlmgdh9c8tcxjvz9qkw038js35mp4dma8'

    it('should keep 12 head and 4 tail characters by default', () => {
      expect(formatNpub(npub)).toBe('npub10elfcs4...dma8')
    })

    it('should middle-truncate symmetrically for a size', () => {
      expect(formatNpub(npub, 'xs')).toBe('npub10el...5mp4dma8')
    })
  })

  describe('formatNumber', () => {
    it('should return the correct localized number with no decimals', () => {
      expect(formatNumber(3000)).toBe('3,000')
      expect(formatNumber(1_000_000)).toBe('1,000,000')
    })

    it('should return the correct localized number with decimals', () => {
      expect(formatNumber(0.795, 2)).toBe('0.80')
    })

    describe('in a locale that groups thousands with dots', () => {
      const { toLocaleString } = Number.prototype

      beforeEach(() => {
        jest
          .spyOn(Number.prototype, 'toLocaleString')
          .mockImplementation(
            function toGermanString(this: number, _locales, options) {
              return toLocaleString.call(this, 'de-DE', options)
            }
          )
      })

      afterEach(() => {
        jest.restoreAllMocks()
      })

      it('keeps every digit of amounts of a million or more', () => {
        expect(formatNumber(42_500_000)).toBe('42.500.000')
        expect(formatNumber(1_234_567.891, 2)).toBe('1.234.567,89')
        expect(formatSpacedSatsAmount(42_500_000)).toBe('42.500.000')
      })

      it('keeps the BTC format unchanged', () => {
        expect(formatSpacedSatsAmount(42_500_000, 0, 'btc')).toBe(
          '0.42 500 000'
        )
      })
    })
  })

  describe('formatFeeRateSatPerVb', () => {
    it('shows two decimals for sub-1 sat/vB rates', () => {
      expect(formatFeeRateSatPerVb(344 / 888)).toBe('0.39')
    })

    it('shows integers for whole rates', () => {
      expect(formatFeeRateSatPerVb(12)).toBe('12')
    })

    it('shows one decimal for fractional rates under 10', () => {
      expect(formatFeeRateSatPerVb(1.5)).toBe('1.5')
    })
  })

  describe('formatShortPubkey', () => {
    it('should return first five and last six characters for long hex', () => {
      expect(
        formatShortPubkey(
          '0248d0b103234567890abcdef0123456789abcdef0123456789abcdef23bf82'
        )
      ).toBe('0248d...23bf82')
    })

    it('should return the full string when it is short enough', () => {
      expect(formatShortPubkey('0248d')).toBe('0248d')
    })
  })

  describe('formatTime', () => {
    it('should return the correct formatted time', () => {
      expect(formatTime(new Date(1_231_006_505_000))).toBe('6:15pm')
    })
  })

  describe('formatNostrCardDate', () => {
    it('should return MMM DD, YYYY · time for a Nostr unix timestamp', () => {
      const localNoon = new Date(2026, 3, 15, 12, 0, 0)
      const unix = Math.floor(localNoon.getTime() / 1000)
      expect(formatNostrCardDate(unix)).toBe('Apr 15, 2026 · 12:00pm')
    })

    it('should return empty string for zero', () => {
      expect(formatNostrCardDate(0)).toBe('')
    })
  })

  describe('formatDate', () => {
    it('should return the correct formatted date', () => {
      expect(formatDate(new Date(1_231_006_505_000))).toBe('Jan 3, 2009')
    })

    it('should work with string date', () => {
      expect(formatDate('2024-03-28T11:51:36.000Z')).toBe('Mar 28, 2024')
    })

    it('should work with number date', () => {
      expect(formatDate(1_711_639_918_000)).toBe('Mar 28, 2024')
    })
  })

  describe('formatTxId', () => {
    const txid = '1111111111111111111114oLvT2'

    it('should return first and last six characters by default', () => {
      expect(formatTxId(txid)).toBe('111111...4oLvT2')
    })

    it('should use 3 characters for the tiny size', () => {
      expect(formatTxId(txid, 'tiny')).toBe('111...vT2')
    })

    it('should use 4 characters for the compact size', () => {
      expect(formatTxId(txid, 'compact')).toBe('1111...LvT2')
    })

    it('should use 8 characters for the wide size', () => {
      expect(formatTxId(txid, 'wide')).toBe('11111111...114oLvT2')
    })
  })

  describe('formatLargeNumber', () => {
    it('should return empty for zero, non-finite, and values under one thousand', () => {
      expect(formatLargeNumber(0)).toBe('')
      expect(formatLargeNumber(Number.NaN)).toBe('')
      expect(formatLargeNumber(42)).toBe('')
      expect(formatLargeNumber(999)).toBe('')
    })

    it('should name short-scale values', () => {
      expect(formatLargeNumber(1000)).toBe('1 thousand')
      expect(formatLargeNumber(1_000_000)).toBe('1 million')
      expect(formatLargeNumber(30_000_000_000)).toBe('30 billion')
      expect(formatLargeNumber(1_500_000_000)).toBe('~2 billion')
      expect(formatLargeNumber(1_234_567)).toBe('~1 million')
      expect(formatLargeNumber(2_100_000_000_000_000)).toBe('~2 quadrillion')
      expect(formatLargeNumber(-5000)).toBe('-5 thousand')
    })

    it('should move to the next word when rounding reaches it', () => {
      expect(formatLargeNumber(999_999)).toBe('~1 million')
      expect(formatLargeNumber(999_999, true)).toBe('~1 million')
    })

    it('should stay on quadrillion above the short scale', () => {
      expect(formatLargeNumber(1e15)).toBe('1 quadrillion')
      expect(formatLargeNumber(2e15)).toBe('2 quadrillion')
      expect(formatLargeNumber(1.5e15)).toBe('~2 quadrillion')
      expect(formatLargeNumber(3e18)).toBe('3,000 quadrillion')
    })

    it('should use European long-scale naming when european is true', () => {
      expect(formatLargeNumber(1e9, true)).toBe('1 milliard')
      expect(formatLargeNumber(1e12, true)).toBe('1 billion')
      expect(formatLargeNumber(1e15, true)).toBe('1 billiard')
      expect(formatLargeNumber(1e18, true)).toBe('1 trillion')
      expect(formatLargeNumber(1e21, true)).toBe('1 trilliard')
    })
  })
})

describe('formatShortSats', () => {
  it('keeps small amounts exact and compacts thousands', () => {
    expect(formatShortSats(12)).toBe('12 sats')
    expect(formatShortSats(1400)).toBe('1.4k sats')
    expect(formatShortSats(43_000)).toBe('43k sats')
    expect(formatShortSats(1000)).toBe('1k sats')
    expect(formatShortSats(2_400_000)).toBe('2.4m sats')
  })

  it('moves to millions when thousands round up to a thousand', () => {
    expect(formatShortSats(999_600)).toBe('1m sats')
    expect(formatShortSats(999_499)).toBe('999k sats')
  })

  it('marks a lower bound with a plus', () => {
    expect(formatShortSats(1400, true)).toBe('1.4k+ sats')
  })

  it('rounds a lower bound down so it never overstates the total', () => {
    expect(formatShortSats(1450, true)).toBe('1.4k+ sats')
    expect(formatShortSats(1450)).toBe('1.5k sats')
    expect(formatShortSats(999_600, true)).toBe('999k+ sats')
    expect(formatShortSats(12.9, true)).toBe('12+ sats')
  })
})

describe('formatSatsAsBtc', () => {
  it('drops trailing zeros', () => {
    expect(formatSatsAsBtc(150_000)).toBe('0.0015')
    expect(formatSatsAsBtc(100_000_000)).toBe('1')
  })

  it('keeps all eight decimals when needed', () => {
    expect(formatSatsAsBtc(1)).toBe('0.00000001')
  })

  it('keeps zeros in the integer part', () => {
    expect(formatSatsAsBtc(1_000_000_000)).toBe('10')
    expect(formatSatsAsBtc(5_000_000_000)).toBe('50')
  })

  it('formats zero sats as "0"', () => {
    expect(formatSatsAsBtc(0)).toBe('0')
  })
})

describe('formatBtc', () => {
  it('drops trailing zeros', () => {
    expect(formatBtc(0.0015)).toBe('0.0015')
    expect(formatBtc(21)).toBe('21')
  })

  it('rounds to eight decimals', () => {
    expect(formatBtc(0.123_456_789)).toBe('0.12345679')
  })
})

describe('formatMaskedFiat', () => {
  it('shows the fiat value with two decimals', () => {
    expect(formatMaskedFiat(12.345, false)).toBe(formatNumber(12.345, 2))
  })

  it('hides the value in privacy mode', () => {
    expect(formatMaskedFiat(12.345, true)).toBe(PRIVACY_MASK)
  })
})

describe('formatSpacedSatsAmount', () => {
  it('formats sats without zero padding as integer', () => {
    expect(formatSpacedSatsAmount(21)).toBe('21')
    expect(formatSpacedSatsAmount(42_500)).toBe('42,500')
    expect(formatSpacedSatsAmount(150_000_000)).toBe('150,000,000')
  })

  it('formats btc with 8 decimals and 3-digit spacing matching SSStyledSatText', () => {
    expect(formatSpacedSatsAmount(21, 0, 'btc')).toBe('0.00 000 021')
    expect(formatSpacedSatsAmount(21_000, 0, 'btc')).toBe('0.00 021 000')
    expect(formatSpacedSatsAmount(150_000_000, 0, 'btc')).toBe('1.50 000 000')
    expect(formatSpacedSatsAmount(0, 0, 'btc')).toBe('0.00 000 000')
  })

  it('applies zero padding when useZeroPadding is enabled in sats mode', () => {
    expect(formatSpacedSatsAmount(21, 0, 'sats', true)).toBe('0.00 000 021')
    expect(formatSpacedSatsAmount(21_000, 0, 'sats', true)).toBe('0.00 021 000')
  })
})

describe('formatMaskedSats', () => {
  it('labels the rounded amount in sats', () => {
    expect(formatMaskedSats(1234.4, false)).toBe(
      `${formatNumber(1234)} ${t('bitcoin.sats')}`
    )
  })

  it('respects btc currency unit and zero padding', () => {
    expect(formatMaskedSats(21_000, false, 'btc')).toBe('0.00021000 BTC')
    expect(formatMaskedSats(21_000, false, 'sats', true)).toBe(
      '0.00021000 sats'
    )
  })

  it('hides the amount in privacy mode', () => {
    expect(formatMaskedSats(1234, true)).toBe(
      `${PRIVACY_MASK} ${t('bitcoin.sats')}`
    )
    expect(formatMaskedSats(1234, true, 'btc')).toBe(
      `${PRIVACY_MASK} ${t('bitcoin.btc')}`
    )
  })
})

describe('formatConfirmations', () => {
  it('reads as confirmed while the count is not known', () => {
    expect(formatConfirmations(null)).toBe(t('bitcoin.confirmations.confirmed'))
  })

  it('reads as unconfirmed without a confirmation', () => {
    expect(formatConfirmations(0)).toBe(t('bitcoin.confirmations.unconfirmed'))
  })
})

describe('formatConfirmationsWithBlock', () => {
  it('shows the block without a count while the count is not known', () => {
    expect(formatConfirmationsWithBlock(null, 330_183)).toBe(
      `${t('bitcoin.confirmations.confirmed')} • 330,183`
    )
  })

  it('shows the count next to the block', () => {
    expect(formatConfirmationsWithBlock(1, 330_183)).toBe(
      `${t('bitcoin.confirmations.oneConf')} • 330,183`
    )
  })
})

describe('formatBlockWeight', () => {
  it('shows the weight against the block limit in weight units', () => {
    expect(formatBlockWeight(1_039_432)).toBe('1,039,432 / 4,000,000 WU')
  })
})

describe('formatMilliseconds', () => {
  it.each([
    [0, '0 ms'],
    [999, '999 ms'],
    [1000, '1 s'],
    [12_345, '12.35 s']
  ])('formats %s', (ms, expected) => {
    expect(formatMilliseconds(ms)).toBe(expected)
  })
})

describe('formatDifficulty', () => {
  it('keeps significant digits for difficulties below 1', () => {
    expect(formatDifficulty(0.048_597_145_348_733_74)).toBe(
      (0.0486).toLocaleString(undefined, { maximumFractionDigits: 4 })
    )
  })

  it('rounds difficulties of 1 and above to whole numbers', () => {
    expect(formatDifficulty(1_234_567.89)).toBe((1_234_568).toLocaleString())
  })
})
