import { t } from '@/locales'
import { formatExpiresRelative } from '@/utils/relativeTime'
import { time } from '@/utils/time'

const NOW = 1_800_000_000_000

function expiresIn(ms: number) {
  return formatExpiresRelative(NOW + ms, NOW)
}

describe('formatExpiresRelative', () => {
  it.each([
    [time.hours(1) + time.seconds(5), 1],
    [time.hours(2) - time.seconds(1), 1],
    [time.hours(24), 24]
  ])('never promises more hours than are left (%s ms)', (ms, count) => {
    expect(expiresIn(ms)).toBe(
      t('lightning.paymentDetails.relative.inHours', { count })
    )
  })

  it('never promises more days than are left', () => {
    expect(expiresIn(time.days(3) + time.hours(1))).toBe(
      t('lightning.paymentDetails.relative.inDays', { count: 3 })
    )
  })

  it('counts a started minute as a minute', () => {
    expect(expiresIn(time.minutes(4) + time.seconds(30))).toBe(
      t('lightning.paymentDetails.relative.inMinutes', { count: 5 })
    )
  })

  it('reports an expired invoice', () => {
    expect(expiresIn(0)).toBe(t('lightning.paymentDetails.relative.expired'))
  })
})
