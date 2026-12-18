import { Colors, Sizes } from '@/styles'
import {
  getTransactionIconColor,
  getTransactionIconSize
} from '@/utils/transactionIcon'

describe('transactionIcon', () => {
  describe('getTransactionIconSize', () => {
    it('returns a size smaller than the corresponding text size', () => {
      const sizes = ['md', 'xl', '4xl'] as const
      for (const size of sizes) {
        const iconSize = getTransactionIconSize(size)
        expect(iconSize).toBeGreaterThan(0)
        expect(iconSize).toBeLessThan(Sizes.text.fontSize[size])
      }
    })

    it('scales proportionally across card text sizes', () => {
      expect(getTransactionIconSize('md')).toBe(10)
      expect(getTransactionIconSize('xl')).toBe(13)
      expect(getTransactionIconSize('4xl')).toBe(22)
    })
  })

  describe('getTransactionIconColor', () => {
    it('returns muted green for receive', () => {
      expect(getTransactionIconColor('receive')).toBe(Colors.mutedGreen)
    })

    it('returns muted red for send', () => {
      expect(getTransactionIconColor('send')).toBe(Colors.mutedRed)
    })

    it('returns neutral gray when neutral is true', () => {
      expect(getTransactionIconColor('receive', true)).toBe(Colors.gray[400])
      expect(getTransactionIconColor('send', true)).toBe(Colors.gray[400])
    })
  })
})
