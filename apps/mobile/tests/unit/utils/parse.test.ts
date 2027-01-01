import {
  addLabelTag,
  addLabelTags,
  ensureBitcoinPrefix,
  normalizeUtxoLabelForDisplay,
  parseDescriptor,
  parseLabel,
  parseLabelTags,
  parseUriParameters,
  readBitcoinUriAmount,
  resolveExplorerAddressParam,
  sanitizeScannedText,
  stripBitcoinPrefix
} from '@/utils/parse'

describe('parse utils', () => {
  describe('addLabelTags', () => {
    it('adds only the tags the label does not have', () => {
      expect(addLabelTags('Rent #kyc', ['kyc', 'cold'])).toBe('Rent #kyc #cold')
      expect(addLabelTags('', ['kyc'])).toBe('#kyc')
      expect(addLabelTags('Rent', [])).toBe('Rent')
    })
  })

  describe('addLabelTag', () => {
    it('appends the tag after the label and its tags', () => {
      expect(addLabelTag('rent #bills', 'selfsend')).toBe(
        'rent #bills #selfsend'
      )
      expect(addLabelTag('', 'selfsend')).toBe('#selfsend')
    })

    it('keeps text that follows a mid-label hash', () => {
      expect(addLabelTag('Invoice #12 from Bob', 'selfsend')).toBe(
        'Invoice #12 from Bob #selfsend'
      )
    })

    it('leaves the label alone when the tag is already there', () => {
      expect(addLabelTag('moved #selfsend coins', 'selfsend')).toBe(
        'moved #selfsend coins'
      )
    })
  })

  describe('ensureBitcoinPrefix', () => {
    it('adds the scheme once and trims', () => {
      expect(ensureBitcoinPrefix(' abc?amount=1 ')).toBe('bitcoin:abc?amount=1')
      expect(ensureBitcoinPrefix('BITCOIN:abc')).toBe('BITCOIN:abc')
    })
  })

  describe('stripBitcoinPrefix', () => {
    it('should strip lowercase bitcoin: prefix', () => {
      expect(stripBitcoinPrefix('bitcoin:abc123')).toBe('abc123')
    })

    it('should strip uppercase BITCOIN: prefix', () => {
      expect(stripBitcoinPrefix('BITCOIN:abc123')).toBe('abc123')
    })

    it('should strip mixed case Bitcoin: prefix', () => {
      expect(stripBitcoinPrefix('Bitcoin:abc123')).toBe('abc123')
    })

    it('should return original string if no prefix', () => {
      expect(stripBitcoinPrefix('abc123')).toBe('abc123')
    })

    it('should handle empty string', () => {
      expect(stripBitcoinPrefix('')).toBe('')
    })

    it('should handle address with query params', () => {
      expect(stripBitcoinPrefix('bitcoin:abc123?amount=1.5')).toBe(
        'abc123?amount=1.5'
      )
    })
  })

  describe('parseUriParameters', () => {
    it('should parse address without parameters', () => {
      const result = parseUriParameters('bc1qtest123')
      expect(result).toStrictEqual({ address: 'bc1qtest123' })
    })

    it('should parse address with amount', () => {
      const result = parseUriParameters('bc1qtest123?amount=1.5')
      expect(result).toStrictEqual({
        address: 'bc1qtest123',
        amount: 1.5,
        label: undefined
      })
    })

    it('should parse address with label', () => {
      const result = parseUriParameters('bc1qtest123?label=Test%20Payment')
      expect(result).toStrictEqual({
        address: 'bc1qtest123',
        amount: undefined,
        label: 'Test Payment'
      })
    })

    it('should parse address with amount and label', () => {
      const result = parseUriParameters('bc1qtest123?amount=0.001&label=Coffee')
      expect(result).toStrictEqual({
        address: 'bc1qtest123',
        amount: 0.001,
        label: 'Coffee'
      })
    })

    it('should return null for empty string', () => {
      const result = parseUriParameters('')
      expect(result).toBeNull()
    })

    it('should handle address with empty query string', () => {
      const result = parseUriParameters('bc1qtest123?')
      expect(result).toStrictEqual({
        address: 'bc1qtest123',
        amount: undefined,
        label: undefined
      })
    })

    it('decodes a percent-encoded label only once', () => {
      expect(
        parseUriParameters('bc1qtest123?amount=0.001&label=50%25%20off')
      ).toStrictEqual({
        address: 'bc1qtest123',
        amount: 0.001,
        label: '50% off'
      })
    })

    it.each(['%ZZ', '%E0%A4%A'])(
      'keeps the exact address and amount when the label is malformed (%s)',
      (label) => {
        const result = parseUriParameters(
          `bc1qtest123?amount=0.001&label=${label}`
        )
        expect(result?.address).toBe('bc1qtest123')
        expect(result?.amount).toBe(0.001)
      }
    )
  })

  describe('parseUriParameters amount', () => {
    it.each([
      ['1.5', 1.5],
      ['0.00001', 0.000_01],
      ['.5', 0.5],
      ['2.', 2],
      ['0', 0]
    ])('reads the decimal amount %s', (amount, expected) => {
      expect(parseUriParameters(`bc1qtest123?amount=${amount}`)?.amount).toBe(
        expected
      )
    })

    it.each([
      '1,5',
      '0.001abc',
      '1e3',
      '0x10',
      '-1',
      ' 1',
      'Infinity',
      '0.001&amount=5'
    ])('drops the malformed amount %s but keeps the address', (amount) => {
      expect(parseUriParameters(`bc1qtest123?amount=${amount}`)).toMatchObject({
        address: 'bc1qtest123',
        amount: undefined
      })
    })
  })

  describe('readBitcoinUriAmount', () => {
    it('reads a plain decimal amount whatever the key case', () => {
      expect(readBitcoinUriAmount('bitcoin:bc1qtest123?amount=0.5')).toBe(0.5)
      expect(readBitcoinUriAmount('BITCOIN:BC1QTEST123?AMOUNT=0.01')).toBe(0.01)
    })

    it.each([
      'bitcoin:bc1qtest123',
      'bitcoin:bc1qtest123?amount=0.001xyz',
      'bitcoin:bc1qtest123?amount=1e-3',
      'bitcoin:bc1qtest123?amount=0x1&pj=https://payjo.in/abc',
      'bitcoin:bc1qtest123?amount=1&AMOUNT=2'
    ])('has no amount for %s', (uri) => {
      expect(readBitcoinUriAmount(uri)).toBeUndefined()
    })
  })

  describe('resolveExplorerAddressParam', () => {
    it.each(['%ZZ', '50%25%20off', '%E0%A4%A'])(
      'returns the address of a uri whose label is %s',
      (label) => {
        expect(
          resolveExplorerAddressParam(
            `bitcoin:bc1qtest123?amount=0.001&label=${label}`
          )
        ).toBe('bc1qtest123')
      }
    )
  })

  describe('parseLabel', () => {
    it('should return label with no tags', () => {
      const result = parseLabel('Test label')
      expect(result.label).toBe('Test label')
      expect(result.tags).toHaveLength(0)
    })

    it('should return label with tags', () => {
      const result = parseLabel('Test label #kyc #satsigner')
      expect(result.label).toBe('Test label')
      expect(result.tags).toStrictEqual(['kyc', 'satsigner'])
    })

    it('should dedupe repeated tags', () => {
      const result = parseLabel('Test label #vault #vault #kyc')
      expect(result.tags).toStrictEqual(['vault', 'kyc'])
    })

    it('should return label with single-character tags', () => {
      const result = parseLabel('Test label #k #vault')
      expect(result.label).toBe('Test label')
      expect(result.tags).toStrictEqual(['k', 'vault'])
    })
  })

  describe('parseLabelTags', () => {
    it('should return only label', () => {
      const result = parseLabelTags('My label', [])
      expect(result).toBe('My label')
    })

    it('should return label and tags', () => {
      const result = parseLabelTags('My label', ['endthefed', 'nokyc'])
      expect(result).toBe('My label #endthefed #nokyc')
    })

    it('should return only tags', () => {
      const result = parseLabelTags('', ['endthefed', 'nokyc'])
      expect(result).toBe('#endthefed #nokyc')
    })
  })

  describe('normalizeUtxoLabelForDisplay', () => {
    it('keeps plain labels', () => {
      expect(normalizeUtxoLabelForDisplay('payjoin')).toBe('payjoin')
    })

    it('shows tags when there is no label text', () => {
      expect(normalizeUtxoLabelForDisplay('#alpha #beta')).toBe('#alpha #beta')
    })

    it('collapses legacy repeated [change] labels while keeping tags', () => {
      expect(normalizeUtxoLabelForDisplay('[change], [change], [change]')).toBe(
        '[change]'
      )
      expect(normalizeUtxoLabelForDisplay('[change], [change] #kyc')).toBe(
        '[change] #kyc'
      )
    })

    it('shows label text with tags', () => {
      expect(normalizeUtxoLabelForDisplay('payjoin #alpha')).toBe(
        'payjoin #alpha'
      )
    })
  })

  describe('parseDescriptor', () => {
    it('extracts mainnet xpub from wpkh descriptor', () => {
      const d =
        "wpkh([d34db33f/84'/0'/0']xpub6CUGRUonZSQ4TWtTMmzXdrXDtypWZiD6gkqamhVgBkt3Y5MpcMbTexKCNc5shV4zrtJzeYp5G5ayUCsKcxV4kVFCYiyCMJNWv4sh2XycHBG/0/*)#jfve3kwe"
      const { xpubs } = parseDescriptor(d)
      expect(xpubs).toStrictEqual([
        'xpub6CUGRUonZSQ4TWtTMmzXdrXDtypWZiD6gkqamhVgBkt3Y5MpcMbTexKCNc5shV4zrtJzeYp5G5ayUCsKcxV4kVFCYiyCMJNWv4sh2XycHBG'
      ])
    })

    it('extracts tpub when the prefix uses uppercase letters', () => {
      const lower =
        "wpkh([60c6c741/84'/1'/0']tpubDDSsu3cncmRPe7hd3TYa419HMeHkdhGKNmUA17dDfyUogBE5pRKDPV14reDahCasFuJK9Zrnb9NXchBXCjhzgxRJgd5XHrVumiiqaTSwedx/0/*)#113CZT8y"
      const upper = lower.replace('tpub', 'TPUB')
      expect(parseDescriptor(upper).xpubs[0].toLowerCase()).toBe(
        parseDescriptor(lower).xpubs[0].toLowerCase()
      )
    })

    it('treats external multipath and /0/* as same xpub material', () => {
      const multipath =
        "wpkh([60c6c741/84'/1'/0']tpubDDSsu3cncmRPe7hd3TYa419HMeHkdhGKNmUA17dDfyUogBE5pRKDPV14reDahCasFuJK9Zrnb9NXchBXCjhzgxRJgd5XHrVumiiqaTSwedx/<0;1>/*)#3qsy06cj"
      const external =
        "wpkh([60c6c741/84'/1'/0']tpubDDSsu3cncmRPe7hd3TYa419HMeHkdhGKNmUA17dDfyUogBE5pRKDPV14reDahCasFuJK9Zrnb9NXchBXCjhzgxRJgd5XHrVumiiqaTSwedx/0/*)#113CZT8y"
      expect(parseDescriptor(multipath)).toStrictEqual(
        parseDescriptor(external)
      )
    })

    it('detects sortedmulti multisig case-insensitively (wsh)', () => {
      const lower =
        "wsh(sortedmulti(2,[73c5da0a/48'/1'/0'/2']tpubDFH9dgzveyD8zTbPUFuLrGmCydNvxehyNdUXKJAQN8x4aZ4j6UZqGfnqFrD4NqyaTVGKbvEW54tsvPTK2UoSbCC1PJY8iCNiwTL3RWZEheQ/0/*,[f57a6b99/48'/1'/0'/2']tpubDE8wPPUAhLGBvb4M3RjkhcPpGqQDcsnpQto4Wv5J8PUnLwiYijav8fqPCvumR4YPLF8QYWN4cJhPGa5emobn3bgLZ2LnQ3LBhDJKBhibTv6/0/*))#cflzs9pc"
      const upper = lower.replace('wsh(sortedmulti', 'Wsh(SortedMulti')
      expect(parseDescriptor(upper).xpubs.toSorted()).toStrictEqual(
        parseDescriptor(lower).xpubs.toSorted()
      )
    })

    it("parses Electrum segwit origin [fp/0']", () => {
      const d =
        "wpkh([e30a0cd1/0']xpub6CUGRUonZSQ4TWtTMmzXdrXDtypWZiD6gkqamhVgBkt3Y5MpcMbTexKCNc5shV4zrtJzeYp5G5ayUCsKcxV4kVFCYiyCMJNWv4sh2XycHBG/0/*)"
      const { hardenedPath, xpubs } = parseDescriptor(d)
      expect(hardenedPath).toBe('m/0h')
      expect(xpubs).toHaveLength(1)
    })
  })

  describe('sanitizeScannedText', () => {
    it('drops spaces, zero-width and control characters but keeps newlines', () => {
      expect(sanitizeScannedText(' wpkh( xpub\u200B )\u0007\nnext ')).toBe(
        'wpkh(xpub)\nnext'
      )
    })

    it('drops tabs, carriage returns, no-break spaces and the byte order mark', () => {
      expect(sanitizeScannedText('\uFEFFxp\tub\r\u00A0key')).toBe('xpubkey')
    })

    it('trims surrounding newlines', () => {
      expect(sanitizeScannedText('\nxpub\n')).toBe('xpub')
    })

    it('trims newlines left behind by stripped invisible characters', () => {
      expect(sanitizeScannedText('\u200B\nxpub\n\u0007')).toBe('xpub')
    })

    it('folds compatibility characters with NFKC', () => {
      expect(sanitizeScannedText('\uFF58\uFF50\uFF55\uFF42')).toBe('xpub')
    })

    it('returns an empty string for blank input', () => {
      expect(sanitizeScannedText('  \t ')).toBe('')
    })
  })
})
