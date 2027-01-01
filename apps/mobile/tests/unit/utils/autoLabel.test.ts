import {
  dedupeRepeatedChangeLabel,
  deriveTxFallbackLabel,
  extractInheritedInputTags,
  extractInputProvenance,
  formatChangeLabel,
  getChangeOutputRole,
  isBareChangeLabel,
  resolveChangeContext,
  stripChangePrefix,
  upgradeBareChangeLabel
} from '@/utils/autoLabel'

describe('stripChangePrefix', () => {
  it('strips single and stacked change or decoy prefixes', () => {
    expect(stripChangePrefix('[change] rent')).toBe('rent')
    expect(stripChangePrefix('[change] [change] rent')).toBe('rent')
    expect(stripChangePrefix('[decoy] rent')).toBe('rent')
    expect(stripChangePrefix('[change for] rent')).toBe('rent')
    expect(stripChangePrefix('[change] ')).toBe('')
    expect(stripChangePrefix('Change')).toBe('')
  })
})

describe('isBareChangeLabel', () => {
  it('matches bare and repeated change/decoy labels', () => {
    expect(isBareChangeLabel('[change]')).toBe(true)
    expect(isBareChangeLabel('[change] ')).toBe(true)
    expect(isBareChangeLabel('[decoy]')).toBe(true)
    expect(isBareChangeLabel('[change], [change], [change]')).toBe(true)
    expect(isBareChangeLabel('[change] #kyc')).toBe(true)
  })

  it('rejects labels with real context', () => {
    expect(isBareChangeLabel('[change] rent')).toBe(false)
    expect(isBareChangeLabel('rent')).toBe(false)
    expect(isBareChangeLabel('')).toBe(false)
  })
})

describe('dedupeRepeatedChangeLabel', () => {
  it('collapses repeated change labels and preserves tags', () => {
    expect(dedupeRepeatedChangeLabel('[change], [change], [change]')).toBe(
      '[change]'
    )
    expect(dedupeRepeatedChangeLabel('[change] rent, [change] rent')).toBe(
      '[change] rent'
    )
    expect(dedupeRepeatedChangeLabel('[change], [change] #kyc')).toBe(
      '[change] #kyc'
    )
  })

  it('keeps non-change comma-separated labels intact', () => {
    expect(dedupeRepeatedChangeLabel('Alice, Bob')).toBe('Alice, Bob')
  })

  it('preserves text after hashtags on ordinary labels', () => {
    expect(dedupeRepeatedChangeLabel('Invoice #12 from Bob')).toBe(
      'Invoice #12 from Bob'
    )
    expect(dedupeRepeatedChangeLabel('Invoice #12 from Bob, Alice')).toBe(
      'Invoice #12 from Bob, Alice'
    )
  })
})

describe('formatChangeLabel', () => {
  it('formats change and decoy labels without trailing space or stacked prefixes', () => {
    expect(formatChangeLabel('rent')).toBe('[change] rent')
    expect(formatChangeLabel('[change] rent')).toBe('[change] rent')
    expect(formatChangeLabel('')).toBe('[change]')
    expect(formatChangeLabel('rent', ['kyc'])).toBe('[change] rent #kyc')
    expect(formatChangeLabel('rent #kyc', ['kyc', 'vault'])).toBe(
      '[change] rent #kyc #vault'
    )
    expect(formatChangeLabel('rent', ['kyc'], 'decoy')).toBe(
      '[decoy] rent #kyc'
    )
    expect(formatChangeLabel('', [], 'decoy')).toBe('[decoy]')
  })

  it('preserves non-tag text that follows a hashtag', () => {
    expect(formatChangeLabel('Invoice #12 from Bob')).toBe(
      '[change] Invoice from Bob #12'
    )
  })
})

describe('upgradeBareChangeLabel', () => {
  it('preserves role and merges existing tags when upgrading bare labels', () => {
    expect(upgradeBareChangeLabel('[change] #kyc', 'Rent #vault')).toBe(
      '[change] Rent #vault #kyc'
    )
    expect(upgradeBareChangeLabel('[decoy] #kyc', 'Rent')).toBe(
      '[decoy] Rent #kyc'
    )
    expect(upgradeBareChangeLabel('[decoy]', '#shopping')).toBe(
      '[decoy] #shopping'
    )
    expect(upgradeBareChangeLabel('[change], [change] #kyc', 'Rent')).toBe(
      '[change] Rent #kyc'
    )
  })
})

describe('getChangeOutputRole', () => {
  it('detects decoy vs change role', () => {
    expect(getChangeOutputRole('[decoy]')).toBe('decoy')
    expect(getChangeOutputRole('[decoy] #kyc')).toBe('decoy')
    expect(getChangeOutputRole('[change] #kyc')).toBe('change')
    expect(getChangeOutputRole('')).toBe('change')
  })
})

describe('extractInheritedInputTags', () => {
  it('keeps user tags and drops automatic transaction tags', () => {
    expect(
      extractInheritedInputTags([
        { label: 'Exchange #kyc #selfsend #rbf' },
        { label: 'Vault #kyc #cold #consolidation #dust #payjoin' }
      ])
    ).toStrictEqual(['kyc', 'cold'])
  })
})

describe('extractInputProvenance', () => {
  it('extracts deduplicated source labels with change prefixes stripped', () => {
    expect(
      extractInputProvenance([
        { label: '[change] Exchange #kyc' },
        { label: 'Exchange' },
        { label: 'Mining #nokyc' },
        { label: 'Third source' }
      ])
    ).toBe('Exchange, Mining')
  })

  it('reads the original sources from change that already names them', () => {
    expect(extractInputProvenance([{ label: '[change] from Exchange' }])).toBe(
      'Exchange'
    )
    expect(
      extractInputProvenance([
        { label: '[change] from Exchange, Mining #kyc' },
        { label: '[decoy] from Exchange' },
        { label: 'Third source' }
      ])
    ).toBe('Exchange, Mining')
  })

  it('does not repeat "from" on a label the user wrote', () => {
    expect(extractInputProvenance([{ label: 'from Mom' }])).toBe('Mom')
  })

  it('finds no source in change labelled after its own transaction', () => {
    expect(
      extractInputProvenance([
        { label: '[change] RBF' },
        { label: '[change] Self-send #selfsend' },
        { label: '[decoy] to tb1q...jzsx' }
      ])
    ).toBe('')
  })

  it('keeps user labels that only resemble generated ones', () => {
    expect(
      extractInputProvenance([{ label: '[change] to Alice' }, { label: 'RBF' }])
    ).toBe('to Alice, RBF')
  })
})

describe('resolveChangeContext', () => {
  const recipient = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'

  it('prefers explicit tx label over fallbacks', () => {
    expect(
      resolveChangeContext({
        inputs: [{ label: 'Exchange #kyc' }],
        outputs: [{ label: 'rent', to: recipient }],
        replacesTxid: 'a'.repeat(64),
        txLabel: 'rent'
      })
    ).toBe('rent')
  })

  it('uses RBF when replacing an unlabeled transaction', () => {
    expect(
      resolveChangeContext({
        inputs: [{ label: 'Exchange' }],
        outputs: [{ label: '', to: recipient }],
        replacesTxid: 'a'.repeat(64),
        txLabel: ''
      })
    ).toBe('RBF')
  })

  it('uses Self-send when all recipient outputs belong to ownAddresses', () => {
    expect(
      resolveChangeContext({
        inputs: [{ label: '' }],
        outputs: [
          { label: '', to: 'tb1qown' },
          { kind: 'change', label: 'Change', to: 'tb1qchange' }
        ],
        ownAddresses: new Set(['tb1qown', 'tb1qchange']),
        txLabel: ''
      })
    ).toBe('Self-send')
  })

  it('falls back to input provenance before recipient address', () => {
    expect(
      resolveChangeContext({
        inputs: [{ label: '[change] Exchange #kyc' }],
        outputs: [{ label: '', to: recipient }],
        txLabel: ''
      })
    ).toBe('from Exchange')
  })

  it('keeps the same context when unlabeled sends are chained', () => {
    const outputs = [{ label: '', to: recipient }]
    const first = resolveChangeContext({
      inputs: [{ label: 'Exchange' }],
      outputs,
      txLabel: ''
    })
    const second = resolveChangeContext({
      inputs: [{ label: formatChangeLabel(first) }],
      outputs,
      txLabel: ''
    })
    expect(second).toBe('from Exchange')
  })

  it('names the new recipient when the input is change from an unlabeled payment', () => {
    expect(
      resolveChangeContext({
        inputs: [{ label: '[change] to tb1q...aaaa' }],
        outputs: [{ label: '', to: recipient }],
        txLabel: ''
      })
    ).toBe('to tb1q...jzsx')
  })

  it('falls back to compact recipient address when inputs have no labels', () => {
    expect(
      resolveChangeContext({
        inputs: [{ label: '' }],
        outputs: [{ label: '', to: recipient }],
        txLabel: ''
      })
    ).toBe('to tb1q...jzsx')
  })

  it('returns empty string when nothing is known', () => {
    expect(
      resolveChangeContext({
        inputs: [{ label: '' }],
        outputs: [{ kind: 'change', label: 'Change', to: 'tb1qchange' }],
        txLabel: ''
      })
    ).toBe('')
  })
})

describe('deriveTxFallbackLabel', () => {
  it('returns empty string instead of repeating bare [change] labels', () => {
    const labels = {
      addr1: { label: '[change]', ref: 'addr1', type: 'addr' as const },
      addr2: { label: '[change]', ref: 'addr2', type: 'addr' as const },
      addr3: { label: '[change]', ref: 'addr3', type: 'addr' as const }
    }
    expect(
      deriveTxFallbackLabel(
        [{ address: 'addr1' }, { address: 'addr2' }, { address: 'addr3' }],
        labels,
        new Set(['addr1', 'addr2', 'addr3'])
      )
    ).toBe('')
  })

  it('prefers recipient address labels and deduplicates them', () => {
    const labels = {
      change1: {
        label: '[change] Alice',
        ref: 'change1',
        type: 'addr' as const
      },
      payee1: { label: 'Alice', ref: 'payee1', type: 'addr' as const },
      payee2: { label: 'Alice', ref: 'payee2', type: 'addr' as const }
    }
    expect(
      deriveTxFallbackLabel(
        [{ address: 'payee1' }, { address: 'payee2' }, { address: 'change1' }],
        labels,
        new Set(['change1'])
      )
    ).toBe('Alice')
  })

  it('extracts deduplicated context when only change labels have context', () => {
    const labels = {
      change1: {
        label: '[change] rent',
        ref: 'change1',
        type: 'addr' as const
      },
      change2: { label: '[decoy] rent', ref: 'change2', type: 'addr' as const }
    }
    expect(
      deriveTxFallbackLabel(
        [{ address: 'change1' }, { address: 'change2' }],
        labels,
        new Set(['change1', 'change2'])
      )
    ).toBe('rent')
  })
})
