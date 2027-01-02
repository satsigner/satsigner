import { localizeFinding } from '@/utils/privacy/findingText'
import type { Finding } from '@/utils/privacy/types'

function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    description: 'engine description',
    id: 'h3-cioh',
    recommendation: 'engine recommendation',
    scoreImpact: -5,
    severity: 'medium',
    title: 'engine title',
    ...overrides
  }
}

describe('localizeFinding', () => {
  it('translates a finding whose id has a locale entry', () => {
    const text = localizeFinding(makeFinding({ id: 'h3-cioh' }))

    expect(text.title).not.toBe('engine title')
    expect(text.title.length).toBeGreaterThan(0)
  })

  it('interpolates the finding params', () => {
    const text = localizeFinding(
      makeFinding({ id: 'h3-cioh', params: { count: 4 } })
    )

    expect(text.title).toContain('4')
    expect(text.title).not.toContain('%{')
  })

  it('prefers the variant text over the base text', () => {
    const base = localizeFinding(
      makeFinding({ id: 'bip47-notification', params: { _variant: 'clean' } })
    )
    const toxic = localizeFinding(
      makeFinding({ id: 'bip47-notification', params: { _variant: 'toxic' } })
    )

    expect(base.description).not.toBe(toxic.description)
  })

  it('falls back to the engine text for an unknown finding id', () => {
    const finding = makeFinding({ id: 'not-a-real-finding' as Finding['id'] })
    const text = localizeFinding(finding)

    expect(text.title).toBe('engine title')
    expect(text.description).toBe('engine description')
    expect(text.recommendation).toBe('engine recommendation')
  })

  it('falls back to the engine text when the variant is unknown', () => {
    const finding = makeFinding({
      id: 'h3-cioh',
      params: { _variant: 'not-a-variant' }
    })

    expect(localizeFinding(finding).title).not.toBe('engine title')
  })
})
